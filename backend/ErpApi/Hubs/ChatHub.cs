using System.Collections.Concurrent;
using System.Security.Claims;
using ErpApi.Authorization;
using ErpApi.Data;
using ErpApi.DTOs;
using ErpApi.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace ErpApi.Hubs;

// A SignalR "hub" keeps an open connection (WebSocket) with every browser,
// so the server can PUSH data instantly: chat messages, notifications, who is online.
//
// Browser -> server : connection.invoke("SendMessage", "hi")  calls SendMessage below
// Server -> browser : Clients.All.SendAsync("ReceiveMessage", ...)  runs connection.on("ReceiveMessage") in React
[Authorize]
public class ChatHub : Hub
{
    // connectionId -> user. "static" because a NEW ChatHub object is created for every call,
    // and ConcurrentDictionary because many users connect at the same time.
    private static readonly ConcurrentDictionary<string, OnlineUser> Online = new();

    private readonly AppDbContext _db;
    private readonly PermissionService _permissions;

    // Every logged-in user may CONNECT (live notifications use this hub too),
    // but sending chat messages needs the "chat.use" right.
    public ChatHub(AppDbContext db, PermissionService permissions)
    {
        _db = db;
        _permissions = permissions;
    }

    private async Task EnsureCanChat()
    {
        if (!await _permissions.HasAnyAsync(Context.User!, Permissions.ChatUse))
            throw new HubException("You don't have permission to use the chat.");
    }

    private int UserId => int.Parse(Context.User!.FindFirstValue(ClaimTypes.NameIdentifier)!);
    private string FullName => Context.User!.FindFirstValue("fullName") ?? Context.User!.Identity!.Name!;
    private string Role => Context.User!.FindFirstValue(ClaimTypes.Role) ?? "";

    // Runs when a browser connects.
    public override async Task OnConnectedAsync()
    {
        Online[Context.ConnectionId] = new OnlineUser(UserId, FullName, Role);
        await BroadcastOnlineUsers();
        await base.OnConnectedAsync();
    }

    // Runs when a browser disconnects (tab closed, logout, network lost).
    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        Online.TryRemove(Context.ConnectionId, out _);
        await BroadcastOnlineUsers();
        await base.OnDisconnectedAsync(exception);
    }

    // Called from React: connection.invoke("SendMessage", text)
    public async Task SendMessage(string text)
    {
        text = (text ?? "").Trim();
        if (text.Length == 0) return;
        if (text.Length > 1000) throw new HubException("Message is too long (max 1000 characters).");
        await EnsureCanChat();

        var msg = new ChatMessage { SenderId = UserId, Text = text };
        _db.ChatMessages.Add(msg);
        await _db.SaveChangesAsync();

        // Send to everyone connected, including the sender.
        await Clients.All.SendAsync("ReceiveMessage",
            new ChatMessageDto(msg.Id, msg.SenderId, FullName, msg.Text, msg.SentAt));
    }

    // Called from React while the user types; everyone else sees "X is typing...".
    public async Task Typing()
    {
        await EnsureCanChat();
        await Clients.Others.SendAsync("UserTyping", FullName);
    }

    // One user may have several tabs open, so remove duplicates by user Id.
    private Task BroadcastOnlineUsers() =>
        Clients.All.SendAsync("OnlineUsers", Online.Values.DistinctBy(u => u.Id).OrderBy(u => u.FullName).ToList());

    // Used by the admin panel to show how many people are online.
    public static int OnlineCount => Online.Values.Select(u => u.Id).Distinct().Count();
}
