# 11 – Document Management & AI Assistant

## Part A – Document management (`/documents`)

### What it does

- **Upload** files by drag & drop or by clicking. Each file gets a title, category, visibility and an optional expiry date.
- **Preview** PDFs, images and text files inside the page. Other types (Word, Excel, PowerPoint) can be downloaded.
- **Versions:** "New version" uploads a newer file. Older versions are **kept** and can still be downloaded.
- **Expiry reminders** for contracts, ID proofs and similar documents:
  - a badge shows "Expires soon" or "Expired"
  - a background job notifies HR and the employee 30 days before the date
- **Notifications:** "📄 New company document" goes to everyone, and "📄 New document for you" goes to the employee.
- **Ask AI about a document:** a summary, or your own question (see Part B).

### Who sees what (enforced by the server)

| Visibility (Scope) | Who can open it | Who can upload it |
|---|---|---|
| **Company** (policies, handbook, forms) | everyone with `documents.view` | `documents.manage` (HR) |
| **Employee** (contract, payslip, ID proof) | that employee + `documents.manage` | HR for anyone; employees with `documents.upload` for themselves |
| **Private** | the uploader + `documents.manage` | anyone with `documents.upload` |

Only the uploader or a document manager can add versions, edit details or delete.

**New rights:**

| Right | Meaning |
|---|---|
| `documents.view` | Open the Documents screen |
| `documents.upload` | Upload your own files |
| `documents.manage` | All documents, company publishing, employee files |

When the app starts, the built-in roles get them **once**: HR gets all three, and Employee gets view and upload.

### How files are stored safely (`Services/DocumentStorage.cs`)

| Rule | Why |
|---|---|
| Saved under a **random name** (`4f1c…e2.pdf`), never the user's file name | Nobody can overwrite another file or use tricks like `..\..\appsettings.json` |
| The folder `backend/ErpApi/Storage/documents` is **not** inside `wwwroot` | Files can't be opened by URL; they're served only by `GET /api/documents/{id}/file` **after the rights check** |
| Only allowed types (`pdf png jpg jpeg webp txt csv md docx xlsx pptx`), max **10 MB** | Blocks executables and huge uploads. Both limits are in `appsettings.json` → `Documents`. |
| `.gitignore` excludes `Storage/` | Real company files must never end up in Git |

**Why the browser downloads files with axios, not a normal link:** a normal `<a href>` can't send the login token. `utils/files.js` downloads the file with axios (which adds the token) and gives the browser a temporary `blob:` URL for the preview or download.

### Database (migration `AddDocumentsAi`)

| Table | Holds |
|---|---|
| `Documents` | Title, category, scope, employee, **current** version's file details, expiry, uploader |
| `DocumentVersions` | One row per uploaded file. Old versions are never deleted. |
| `SystemSettings` | `RoleRightsVersion`, so new rights are added to the built-in roles only once. If you deliberately remove a right, a restart won't add it back. |

### API

| Method | URL | Purpose |
|---|---|---|
| GET | `/api/documents?view=all\|company\|mine\|employees&category=&search=` | List (only what you may see) |
| GET | `/api/documents/meta` | Categories, max size, allowed types |
| GET | `/api/documents/{id}` | Details + version history |
| GET | `/api/documents/{id}/file?version=&inline=true` | The file (preview or download) |
| POST | `/api/documents` | Upload. `multipart/form-data`: `File`, `Title`, `Category`, `Scope`, `EmployeeId`, `ExpiryDate`, `Description` |
| POST | `/api/documents/{id}/versions` | New version (`File`, `Note`) |
| PUT | `/api/documents/{id}` | Edit title, description, category, expiry |
| DELETE | `/api/documents/{id}` | Delete the document and every version file |

---

## Part B – AI assistant (Claude)

### What it does

- **✨ Ask AI** in the header, or **AI Assistant** in the ☰ menu, opens a chat panel. It answers questions like:
  - "How many leave days do I have left?"
  - "What are my overdue tasks?"
  - "Who is on leave today?"
  - "Summarize this month's payroll."
  - "Find the leave policy."
  - "How do I apply for leave?"
- **Ask AI about this document:** in a document's panel you get a summary, or an answer to your question (PDF, images and text files).
- Answers show which data the assistant checked ("🔎 Checked: your leave, tasks"), and page names like /leave become clickable links.

### Setting it up – the API key

The assistant uses **Claude**, made by Anthropic. You need an API key from **console.anthropic.com**. Using the API is a paid service.

1. Create a key in the Anthropic Console.
2. Store it as a **user secret**, so it never sits in a file that goes into Git:

```powershell
cd backend/ErpApi
dotnet user-secrets set "Anthropic:ApiKey" "sk-ant-...your key..."
```

   (Alternative: set the environment variable `ANTHROPIC_API_KEY`.)

3. Restart the API with `.\start-backend.ps1`. The panel switches from "isn't set up yet" to ready.

The model is set in `appsettings.json` → `"Anthropic": { "Model": "claude-opus-5-5" }`. You can change it there, for example to `claude-sonnet-5-5`, which is cheaper per token.

> **Privacy:** questions, the data the tools return, and documents you ask about are sent to Anthropic to produce the answer. The panel says so. Decide with your company whether that is acceptable for your data.

### How it works (`Services/Ai/`)

```
Browser: "How many leave days do I have?"
   │  POST /api/ai/chat  { messages: [...earlier text turns...], page: "/leave" }
   ▼
AiController ── checks: ai.use right? key set? rate limit (20 per 5 minutes per user)
   │  builds a system prompt from YOUR rights (which screens you can open)
   │  AiTools.ForUserAsync(you) -> ONLY the tools your rights allow
   ▼
AiService (official Anthropic C# SDK, package "Anthropic")
   1. send conversation + tools to Claude
   2. Claude answers "call get_my_leave"            (stop_reason = tool_use)
   3. our server runs get_my_leave AS YOU, sends the result back
   4. repeat (max 8 rounds) until Claude writes the final answer
   ▼
{ reply, toolsUsed, model }  ->  shown in the chat panel
```

### Security design (the most important part)

| Rule | Where |
|---|---|
| A tool is only **offered** to Claude if you have the right for it. For example, an employee never gets `get_payroll_summary`, and `search_employees` returns `basicSalary: null` without `employees.salary`. | `AiTools.ForUserAsync` |
| Tools run **as the logged-in user**, with the same rules as the normal API (documents use the shared `DocumentAccess.Visible`) | `AiTools`, `DocumentAccess.cs` |
| Tools only **read**. The assistant can't create, change or delete anything; it tells you which screen to use instead. | system prompt + tool list |
| The API key stays on the **server** (user secrets or an environment variable) and is never sent to the browser | `AiService` constructor |
| Rate limit: 20 questions per 5 minutes per user | `AiService.TryUse` |
| AI answers are shown with a small markdown renderer that builds React elements (no raw HTML), so an answer can't inject scripts | `components/ai/Markdown.jsx` |

**So the AI can never show you something you couldn't already open yourself.**

### Request settings explained

```csharp
Model = "claude-opus-5-5",                     // from appsettings
MaxTokens = 16000,
System = [ text + cache_control ],             // the same prompt every round -> cheaper re-reads (prompt caching)
OutputConfig = { Effort = Medium },            // how hard the model thinks; Claude Opus 5.5 always uses adaptive thinking
Betas = [ "server-side-fallback-2026-07-01" ],
Fallbacks = "default",                         // if a safety filter wrongly declines, Anthropic retries on a fallback model
```

- **Refusals:** if the final `stop_reason` is `"refusal"`, the user sees a polite "can't help with that".
- **Tool loop:** Claude's turn is sent back **unchanged**, including its thinking blocks with their signatures. All tool results go back in **one** message, as the API requires.
- **Conversation history:** earlier turns are sent as **plain text only**. The chat lives in the browser tab (sessionStorage) and is cleared when the tab closes. "New chat" clears it at any time.
- **Errors:** they are caught most-specific-first and turned into clear messages:
  - invalid key → 503
  - Anthropic rate limit → 429
  - Anthropic server error → 502
  - no internet → 502
  - AI not configured → 503, with set-up instructions

### Testing without a real key

The API reads `Anthropic:BaseUrl` (normally empty). The automated tests pointed it at a small **fake Claude server** on the same machine. That checked the request (model, fallbacks, betas, cached system prompt, the tools each user is offered), the tool loop, the PDF document block and the rate limit, without spending money. Only set `BaseUrl` for tests like that.

### Files

| Backend | Frontend |
|---|---|
| `Controllers/AiController.cs`: status, chat, document question | `components/ai/AiAssistant.jsx`: the chat panel |
| `Services/Ai/AiService.cs`: Claude calls, tool loop, document blocks | `components/ai/Markdown.jsx`: safe answer formatting |
| `Services/Ai/AiTools.cs`: the 10 read-only tools, permission-filtered | `context/AiContext.jsx`: status, open/close, suggestions |
| `Services/DocumentAccess.cs`: one visibility rule for documents and AI | `pages/documents/DocumentPanel.jsx`: "Ask AI about this document" |

### The 10 tools

| Tool | Needs |
|---|---|
| `get_company_overview` | `dashboard.view` |
| `search_employees` | `employees.view` (salary only with `employees.salary`) |
| `list_departments` | `departments.view` or `employees.view` |
| `get_attendance` | `attendance.view` |
| `get_my_leave`, `who_is_on_leave` | `leave.view` |
| `list_leave_requests` | `leave.approve` or `leave.manage` |
| `list_tasks` | `tasks.view` (`scope=all` only with `tasks.manage`) |
| `get_payroll_summary` | `salary.view` |
| `search_documents` | `documents.view` or `documents.manage` |

**To add a tool:**

1. Add a `ToolDef` in `AiTools.ForUserAsync` inside the right `if (Has(...))`.
2. Give it a clear description.
3. Return a small object; it is serialized to JSON automatically.
