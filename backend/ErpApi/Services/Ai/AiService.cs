using System.Collections.Concurrent;
using System.Text.Json;
using Anthropic;
using Anthropic.Core;
using Anthropic.Models.Beta;
using Anthropic.Models.Beta.Messages;
using ErpApi.DTOs;

namespace ErpApi.Services.Ai;

// Talks to Claude (Anthropic API) through the official Anthropic C# SDK.
//
// How a question is answered ("tool loop"):
//   1. Send the conversation + the list of tools this user may use.
//   2. If Claude asks for a tool (stop_reason "tool_use"), run it here on OUR server with the
//      user's rights, send the result back, and ask again.
//   3. Repeat until Claude gives a final text answer (max 8 rounds).
//
// The API key is read from configuration "Anthropic:ApiKey" (use: dotnet user-secrets) or the
// ANTHROPIC_API_KEY environment variable. It never goes to the browser.
public class AiService
{
    private const int MaxToolRounds = 8;
    private readonly AnthropicClient? _client;
    private readonly ILogger<AiService> _log;

    public string Model { get; }
    public bool Configured => _client != null;

    public AiService(IConfiguration config, ILogger<AiService> log)
    {
        _log = log;
        Model = config["Anthropic:Model"] ?? "claude-opus-5-5";
        var key = config["Anthropic:ApiKey"];
        if (string.IsNullOrWhiteSpace(key)) key = Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY");
        if (!string.IsNullOrWhiteSpace(key))
        {
            _client = new AnthropicClient { ApiKey = key };
            // Only for automated tests against a local fake API. Leave empty in real use.
            var baseUrl = config["Anthropic:BaseUrl"];
            if (!string.IsNullOrWhiteSpace(baseUrl)) _client = new AnthropicClient { ApiKey = key, BaseUrl = baseUrl };
        }
    }

    // ---------- simple per-user rate limit: 20 AI requests per 5 minutes ----------
    private static readonly ConcurrentDictionary<int, Queue<DateTime>> Usage = new();
    public bool TryUse(int userId)
    {
        var q = Usage.GetOrAdd(userId, _ => new Queue<DateTime>());
        lock (q)
        {
            while (q.Count > 0 && q.Peek() < DateTime.UtcNow.AddMinutes(-5)) q.Dequeue();
            if (q.Count >= 20) return false;
            q.Enqueue(DateTime.UtcNow);
            return true;
        }
    }

    // Common request settings. Claude Opus 5.5 always thinks (adaptive); effort controls how much.
    // "fallbacks: default" (beta) re-runs a request on a fallback model if a safety classifier
    // declines it by mistake, instead of failing the user's question.
    private MessageCreateParams BaseParams(string system, List<BetaMessageParam> messages) => new()
    {
        Model = Model,
        MaxTokens = 16000,
        System = new List<BetaTextBlockParam>
        {
            // cache_control: the system prompt is the same on every round of the tool loop -> cheaper re-reads
            new() { Text = system, CacheControl = new BetaCacheControlEphemeral() },
        },
        Messages = messages,
        OutputConfig = new BetaOutputConfig { Effort = Effort.Medium },
        Betas = new List<ApiEnum<string, AnthropicBeta>> { AnthropicBeta.ServerSideFallback2026_07_01 },
        Fallbacks = new Default(), // sent as "fallbacks": "default"
    };

    // ===================== Chat with tools =====================
    public async Task<AiChatResponse> ChatAsync(string system, IEnumerable<AiChatMessage> history, List<AiTools.ToolDef> tools)
    {
        if (_client == null) throw new InvalidOperationException("AI is not configured");

        // Earlier turns are sent as plain text only (no earlier thinking blocks), so the history
        // is always valid even though the browser keeps it.
        var messages = history.Select(m => new BetaMessageParam
        {
            Role = m.Role == "assistant" ? Role.Assistant : Role.User,
            Content = m.Content,
        }).ToList();

        var toolParams = tools.Select(t => (BetaToolUnion)new BetaTool
        {
            Name = t.Name,
            Description = t.Description,
            InputSchema = new()
            {
                Properties = t.Properties.ToDictionary(p => p.Key, p => JsonSerializer.SerializeToElement(p.Value)),
                Required = t.Required.ToList(),
            },
        }).ToList();

        var used = new List<string>();
        for (var round = 0; round < MaxToolRounds; round++)
        {
            var p = BaseParams(system, messages);
            if (toolParams.Count > 0) p = p with { Tools = toolParams };
            BetaMessage response = await _client.Beta.Messages.Create(p);

            // A safety decline that even the fallback model declined.
            if (response.StopReason == "refusal")
                return new AiChatResponse("Sorry, I can't help with that request.", used, response.Model);

            var text = string.Concat(response.Content.Select(b => b.Value).OfType<BetaTextBlock>().Select(t => t.Text)).Trim();
            if (response.StopReason != "tool_use")
            {
                if (response.StopReason == "max_tokens") text += "\n\n_(answer cut short – please ask a narrower question)_";
                return new AiChatResponse(string.IsNullOrEmpty(text) ? "I don't have an answer for that." : text, used, response.Model);
            }

            // Echo Claude's turn back UNCHANGED (thinking blocks keep their signatures),
            // run each requested tool, and answer with ALL results in ONE user message.
            var assistantBlocks = new List<BetaContentBlockParam>();
            var results = new List<BetaContentBlockParam>();
            foreach (var block in response.Content)
            {
                if (block.TryPickText(out var t)) assistantBlocks.Add(new BetaTextBlockParam { Text = t.Text });
                else if (block.TryPickThinking(out var th)) assistantBlocks.Add(new BetaThinkingBlockParam { Thinking = th.Thinking, Signature = th.Signature });
                else if (block.TryPickRedactedThinking(out var rt)) assistantBlocks.Add(new BetaRedactedThinkingBlockParam { Data = rt.Data });
                else if (block.TryPickToolUse(out var tu))
                {
                    assistantBlocks.Add(new BetaToolUseBlockParam { ID = tu.ID, Name = tu.Name, Input = tu.Input });
                    used.Add(tu.Name);
                    results.Add(await RunTool(tools, tu));
                }
            }
            messages.Add(new BetaMessageParam { Role = Role.Assistant, Content = assistantBlocks });
            messages.Add(new BetaMessageParam { Role = Role.User, Content = results });
        }
        return new AiChatResponse("That question needed too many steps. Please ask something more specific.", used, Model);
    }

    private async Task<BetaToolResultBlockParam> RunTool(List<AiTools.ToolDef> tools, BetaToolUseBlock call)
    {
        var tool = tools.FirstOrDefault(t => t.Name == call.Name);
        if (tool == null)
            return new BetaToolResultBlockParam { ToolUseID = call.ID, Content = "This tool is not available to the current user.", IsError = true };
        try
        {
            var result = await tool.Run(call.Input);
            return new BetaToolResultBlockParam { ToolUseID = call.ID, Content = JsonSerializer.Serialize(result) };
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "AI tool {Tool} failed", call.Name);
            return new BetaToolResultBlockParam { ToolUseID = call.ID, Content = "The tool failed while reading data.", IsError = true };
        }
    }

    // ===================== Summarize / ask about a document =====================
    // PDF -> document block, images -> image block, text files -> plain-text document.
    public static bool CanRead(string contentType) =>
        contentType == "application/pdf" || contentType.StartsWith("image/") || contentType.StartsWith("text/");

    public async Task<string> AskDocumentAsync(string system, string filePath, string contentType, string title, string? question)
    {
        if (_client == null) throw new InvalidOperationException("AI is not configured");
        var bytes = await File.ReadAllBytesAsync(filePath);

        BetaContentBlockParam fileBlock = contentType switch
        {
            "application/pdf" => new BetaRequestDocumentBlock { Source = new BetaBase64PdfSource { Data = Convert.ToBase64String(bytes) }, Title = title },
            var t when t.StartsWith("image/") => new BetaImageBlockParam { Source = new BetaBase64ImageSource { Data = Convert.ToBase64String(bytes), MediaType = t } },
            _ => new BetaRequestDocumentBlock { Source = new BetaPlainTextSource { Data = System.Text.Encoding.UTF8.GetString(bytes) }, Title = title },
        };
        var ask = string.IsNullOrWhiteSpace(question)
            ? "Summarize this document for an employee: what it is, the key points (short bullet list), any dates, amounts, deadlines or obligations, and anything that needs action."
            : question.Trim();

        var messages = new List<BetaMessageParam>
        {
            new() { Role = Role.User, Content = new List<BetaContentBlockParam> { fileBlock, new BetaTextBlockParam { Text = ask } } },
        };
        BetaMessage response = await _client.Beta.Messages.Create(BaseParams(system, messages));
        if (response.StopReason == "refusal") return "Sorry, I can't help with this document.";
        var text = string.Concat(response.Content.Select(b => b.Value).OfType<BetaTextBlock>().Select(t => t.Text)).Trim();
        return string.IsNullOrEmpty(text) ? "I couldn't read anything useful from this document." : text;
    }
}
