# 08 – Real-time Chat, Notifications, Admin Panel & the New UI

This chapter explains the newer features:

- the **two colour themes** (Navy & White, Gold & Creamy White) and the theme switcher
- the Amazon-style **☰** hamburger side panel
- the animated dashboard greeting
- **notifications** and the **Team Chat**, both powered by **SignalR**
- the **Admin Panel**

## 1. What is SignalR? (the idea first)

Normal HTTP is **ask → answer**: the browser asks, the server answers, and the connection ends. The server can never start a conversation. So how would your browser learn that *someone else* just sent a chat message?

**SignalR** keeps a connection **open** (using WebSockets), so the server can **push** data to the browser at any moment.

```
                 open connection (WebSocket)
Browser A  ◀══════════════════════════════════▶  ChatHub (server)  ◀══════▶  Browser B
  invoke("SendMessage","hi")  ───────────────▶     saves to DB
                                                   Clients.All.SendAsync("ReceiveMessage", msg) ──▶ both browsers
```

| Direction | Server side (C#) | Browser side (JS) |
|---|---|---|
| Browser → Server | a public method in `ChatHub`, e.g. `SendMessage(string text)` | `connection.invoke('SendMessage', text)` |
| Server → Browser | `Clients.All.SendAsync('ReceiveMessage', data)` | `connection.on('ReceiveMessage', (data) => ...)` |

SignalR is already part of ASP.NET Core 6, so no extra NuGet package is needed. React uses the npm package `@microsoft/signalr`.

## 2. Backend pieces

### New tables (migration `AddChatNotificationsAdmin`)

| Table | Columns |
|---|---|
| `Users` (changed) | + `FullName`, `IsActive`, `CreatedAt` |
| `Notifications` | Id, **UserId**, Title, Message, Type (info/success/warning/announcement), Link, IsRead, CreatedAt |
| `ChatMessages` | Id, **SenderId**, Text (max 1000), SentAt |

Each user gets their **own copy** of a notification, so "read/unread" can be different for each person.

`DbSeeder` sets the admin's name to **Shivam Kumar Sahu**. The name lives in the database, so to change it later, edit it in the Admin Panel.

### `Hubs/ChatHub.cs`

```csharp
[Authorize]
public class ChatHub : Hub
{
    private static readonly ConcurrentDictionary<string, OnlineUser> Online = new();

    public override async Task OnConnectedAsync()     // a browser connected
    {
        Online[Context.ConnectionId] = new OnlineUser(UserId, FullName, Role);
        await BroadcastOnlineUsers();
    }

    public async Task SendMessage(string text)        // called by React
    {
        var msg = new ChatMessage { SenderId = UserId, Text = text };
        _db.ChatMessages.Add(msg);
        await _db.SaveChangesAsync();
        await Clients.All.SendAsync("ReceiveMessage", new ChatMessageDto(...));
    }

    public Task Typing() => Clients.Others.SendAsync("UserTyping", FullName);
}
```

- `[Authorize]` means only logged-in users can connect.
- `Context.ConnectionId` is a unique id for each open browser tab.
- The `Online` dictionary is **static** because ASP.NET creates a *new* hub object for every call, and a static field is shared by all of them.
- `Clients.All` sends to everyone, `Clients.Others` to everyone except the caller, and `Clients.User("5")` to every tab of user 5.

### `Services/NotificationService.cs`

Controllers cannot use `Clients` directly, because that only exists inside the hub. They ask for `IHubContext<ChatHub>` instead:

```csharp
public async Task NotifyAllAsync(string title, string message, string type = "info", string? link = null)
{
    // 1. save one row per active user
    // 2. push it live:
    await _hub.Clients.User(n.UserId.ToString()).SendAsync("ReceiveNotification", ToDto(n));
}
```

Where notifications are created automatically:

| Event | Controller |
|---|---|
| Employee added / removed | `EmployeesController` |
| Department created | `DepartmentsController` |
| Salaries generated / salary paid | `SalariesController` |
| Admin announcement | `NotificationsController.Announce` |

### Logging in to the hub with a JWT (`Program.cs`)

WebSockets cannot send an `Authorization` header, so the token travels in the URL as `?access_token=...`:

```csharp
options.Events = new JwtBearerEvents
{
    OnMessageReceived = context =>
    {
        var token = context.Request.Query["access_token"];
        if (!string.IsNullOrEmpty(token) && context.HttpContext.Request.Path.StartsWithSegments("/hubs"))
            context.Token = token;
        return Task.CompletedTask;
    }
};
```

There are also two smaller changes in `Program.cs`:

- `builder.Services.AddSignalR();` turns SignalR on.
- `app.MapHub<ChatHub>("/hubs/chat");` sets the hub's address.

The CORS policy also needs `.AllowCredentials()`, because SignalR requires it.

### Admin API (`UsersController`)

`[Authorize(Roles = "Admin")]` on the class means any non-Admin gets **403 Forbidden**.

The API also stops an admin from locking themselves out. You cannot delete yourself, disable yourself, or remove your own Admin role.

Inactive users get "account is disabled" when they try to log in (`AuthController`).

## 3. Frontend pieces

### `context/RealtimeContext.jsx`: one connection for the whole app

```jsx
const connection = new signalR.HubConnectionBuilder()
  .withUrl(import.meta.env.VITE_HUB_URL, { accessTokenFactory: () => localStorage.getItem('token') })
  .withAutomaticReconnect()
  .build()

connection.on('ReceiveNotification', (n) => { setNotifications(list => [n, ...list]); setUnread(c => c + 1) })
connection.on('ReceiveMessage', (m) => setMessages(list => [...list, m]))
connection.on('OnlineUsers', setOnlineUsers)
connection.start()
```

- History (old notifications and the last 50 messages) is loaded with normal `api.get` calls first. After that, new items arrive live.
- `useRealtime()` gives any component access to `notifications`, `unread`, `messages`, `sendMessage`, `onlineUsers`, `typingName`, `showToast`, and so on.
- In `App.jsx`, `RealtimeProvider` wraps `MainLayout`. That means it only connects **after login** and disconnects on logout.
- `VITE_HUB_URL` is set in `frontend/.env`. Restart `npm run dev` after changing `.env`.

### Components

| File | What it does |
|---|---|
| `components/NotificationBell.jsx` | 🔔 with a red counter and a drop-down list. Click an item to mark it read and open its page. Clicking outside closes the list. |
| `components/Toasts.jsx` | Small pop-ups in the corner when something new arrives |
| `components/TypingText.jsx` | Typewriter effect: shows one more letter every 70 ms |
| `components/CountUp.jsx` | Numbers count up from 0 on the dashboard cards |
| `pages/Chat.jsx` | Chat bubbles (yours on the right in navy), online users, "X is typing...", auto-scroll |
| `pages/AdminPanel.jsx` | Stats, users table and cards, add/edit/reset password/delete, announcements, who's online |
| `routes/AdminRoute.jsx` | Sends non-admins back to the dashboard |
| `utils/format.js` | `roleLabel('Admin')` returns `'System Master'`; also `timeAgo`, `initials`, `timeOfDay` |

### The Amazon-style header (`layouts/MainLayout.jsx`)

There is just one header bar. The **☰** hamburger is the only navigation button, and every page is reached from the side panel it opens.

```
┌──────────────────────────────────────────────────────────────┐
│ ☰  ERP.hub                 🎨  🔔  💬   Hello, Shivam         │  ← bg-brand-950
│                                         System Master ▾      │
└──────────────────────────────────────────────────────────────┘
```

Clicking **☰** slides in the side panel:

```jsx
<aside className={`fixed inset-y-0 left-0 w-80 transition-transform duration-300
                   ${open ? 'translate-x-0' : '-translate-x-full'}`}>
```

- The panel always exists in the page. It is only moved off-screen (`-translate-x-full`), so CSS can animate the slide.
- A dark overlay sits behind it. Clicking the overlay, the ✕ button, or pressing **Esc** closes the panel.
- The page behind is prevented from scrolling while the panel is open (`document.body.style.overflow = 'hidden'`).
- The hamburger icon is a small inline SVG with three lines. It has `aria-label="Open menu"` so screen readers can announce it.

### The e-commerce style side menu (`components/SideMenu.jsx`)

```
┌──────────────────────────────────┐
│ (SS)● Hello,                  ✕  │  profile header (theme gradient)
│       Shivam Kumar Sahu          │  avatar with initials + online dot
│       [System Master]            │
│ 🔍 Search menu...                 │  filters the menu as you type
├──────────────────────────────────┤
│ [+Add] [Attend] [Payroll] [Chat] │  quick actions
│ MAIN                          ▾  │  collapsible section
│ ▌[🏠] Dashboard               ›  │  ▌ = current page
│      Overview & insights         │
│ PEOPLE MANAGEMENT             ▾  │
│  [👥] Employees               ›  │
│ ...                              │
│ COMMUNICATION                 ▾  │
│  [💬] Team Chat           (3) ›  │  unread badge
│ ADMINISTRATION                ▾  │
│  [🛡] Admin Panel      ADMIN  ›  │  admins only
│ APPEARANCE                       │
│  [Navy & White ✓] [Gold & Cream] │  theme preview cards
├──────────────────────────────────┤
│        [ ⎋ Sign out ]            │  fixed footer
│  Signed in as @admin · v1.0      │
└──────────────────────────────────┘
```

| Feature | How it is built |
|---|---|
| Menu data | The `sections` array. Each item has `to`, `label`, `icon`, `hint` and `keywords`. Add a page by adding one object. |
| Line icons | `components/Icon.jsx` holds inline SVG paths (Heroicons). Use it as `<Icon name="users" />`. |
| Search | `query` state. The items are filtered by label, hint and keywords, so "payroll" finds *Salary & Payroll*. |
| Quick actions | Links at the top of the menu. **Add employee** goes to `/employees?action=new`, and `Employees.jsx` reads that with `useSearchParams` to open the form right away. |
| Collapsible sections | `collapsed` state per section. The height animates with the CSS trick `grid-rows-[1fr]` ↔ `grid-rows-[0fr]`. |
| Active page | `NavLink` passes `isActive`, which draws a coloured bar on the left and fills the icon box. |
| Entrance animation | `key={String(open)}` replays `animate-fade-up` on the sections every time the menu opens. |
| Accessibility | `role="dialog"`, `aria-modal` and `inert` when closed (so you can't Tab into it). The cursor jumps to the search box on open, and focus returns to ☰ on close. **Esc** closes it. |
| Sign out | Always visible in the fixed footer, which doesn't scroll. |

### Multiple themes: Navy & White and Gold & Creamy White

**Idea:** components never use fixed colour names like "navy". They use **`brand-*`** colours (`bg-brand-900`, `text-brand-700`, ...), plus `bg-white` and `bg-page`. A theme only changes the *values* of those colours.

**Step 1: default colours (Navy & White)** in `src/index.css`:

```css
@theme {
  --color-page: #f1f5f9;        /* page background  -> class bg-page   */
  --color-brand-900: #0f1d42;   /* dark navy        -> class bg-brand-900 */
  ...
}
```

**Step 2: the gold theme overrides the same variables:**

```css
[data-theme='gold'] {
  --color-page: #f5eedc;        /* warm cream page */
  --color-white: #fffaf0;       /* "white" becomes creamy white */
  --color-brand-900: #5c4013;   /* deep gold */
  ...
}
```

Tailwind turns `bg-brand-900` into `background-color: var(--color-brand-900)`. When `<html data-theme="gold">` is set, that variable has a new value, so **every element changes colour at once**. No component code changes.

**Step 3: `src/context/ThemeContext.jsx` stores the choice:**

```jsx
const [theme, setTheme] = useState(savedTheme)        // 'navy' or 'gold'

useEffect(() => {
  document.documentElement.dataset.theme = theme      // <html data-theme="gold">
  localStorage.setItem('theme', theme)                // remember for next visit
}, [theme])
```

**Step 4: `src/components/ThemeSwitcher.jsx` is the picker.** It shows two-colour circles and appears in three places:

- the header (🎨 drop-down)
- the side panel ("Theme" section)
- the top-right corner of the login page

**Step 5: no flash of the wrong colours.** `index.html` has a tiny script that applies the saved theme **before** React loads:

```html
<script>
  var t = localStorage.getItem('theme')
  if (t) document.documentElement.dataset.theme = t
</script>
```

**To add a third theme:**

1. Add `[data-theme='green'] { --color-brand-50: ...; ... }` in `index.css`.
2. Add `{ id: 'green', name: 'Green & White', swatch: ['#14532d', '#ffffff'] }` to `themes` in `ThemeContext.jsx`.

That's all you need to do.

### Card hover/click effect: class `card-fx` (`src/index.css`)

Add `card-fx` to any card to get this effect. For dark cards, also add `card-fx-dark`.

- **Hover:** the card lifts 5px, gets a soft shadow in the theme colour, and a glowing line with a bright "arrow head" runs around the border.
- **Click or tap:** the card presses in (`scale: 0.98`). A plain `<div>` card also needs `tabIndex={-1}`, so that a click can **focus** it. The line then keeps running until you click elsewhere. That is also how it works on phones, which have no hover.

**How the moving line is drawn (CSS only, no JavaScript):**

1. A `::before` layer covers the card. It is painted with a `conic-gradient`, a circle of colours that is transparent everywhere except one slice: the line.
2. A **mask** removes the middle (`content-box exclude`), so only a 3px ring at the edge stays visible.
3. `@property --fx-angle` tells the browser that the variable is an **angle**, so it can be animated. The keyframes then turn it from `0deg` to `360deg`, which moves the slice around the card.

```css
@property --fx-angle { syntax: '<angle>'; initial-value: 0deg; inherits: false; }
@keyframes fx-spin { to { --fx-angle: 360deg; } }

.card-fx::before {
  background: conic-gradient(from var(--fx-angle), transparent 0deg 170deg, var(--fx-line) 300deg, var(--fx-head) 345deg, ...);
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  animation: fx-spin 2.4s linear infinite paused;   /* paused until hover/focus */
}
.card-fx:hover::before { opacity: 1; animation-play-state: running; }
```

The hover lift uses the `translate` property instead of `transform`. The `animate-fade-up` entrance animation already uses `transform`, and the two would fight.

**Where each effect is used:**

| Class | Effect | Used on |
|---|---|---|
| `card-fx` | lift, shadow, and a **moving border line** (2px, one loop every 3.2 s) | **Dashboard only**: the stat cards (with a "View details →" arrow that slides), the payroll, department and activity panels |
| `card-hover` | lift 3px, soft theme shadow, thin coloured border, **no moving line** | Department cards, Attendance rows, Employee and Salary cards (phone view), Admin Panel cards |

`card-hover` draws its 1px border with `box-shadow`, so the card never changes size or jumps on hover.

### Animations (`src/index.css`)

Tailwind v4 lets you add colours and animations inside `@theme`:

```css
@theme {
  --color-brand-900: #0f1d42;            /* creates bg-brand-900, text-brand-900, ... */
  --animate-wave: wave 2.2s ease-in-out infinite;   /* creates animate-wave */
  @keyframes wave { 10%, 30% { transform: rotate(14deg); } ... }
}
```

The dashboard greeting combines several of these effects:

| Effect | How it's made |
|---|---|
| 👋 waving hand | `animate-wave` |
| Typed name: "Hello Shivam Kumar Sahu" | `<TypingText>` |
| **(System Master)** badge appears after the name | `onDone`, then `opacity-0 → opacity-100` |
| Tagline changes every 3.5 s | `setInterval` plus `key={line}` to restart `animate-fade-up` |
| Background circles | `animate-float` |
| Cards slide up one after another | `animate-fade-up` with a different `animationDelay` on each card |

Users who turn off animations in Windows get almost no motion, because of the `prefers-reduced-motion` rule.

## 4. Try it yourself

1. Log in as `admin` and go to **Admin Panel**, then **+ Add User** (for example `hr1` / `Hr@1234`, role HR).
2. Open a **second browser**, or a private window, and log in as `hr1`.
3. Open **Team Chat** in both. Type in one, and the other shows "is typing..." and then the message.
4. As admin, send an **announcement**. The bell in the other window turns red instantly.
5. As `hr1`, try opening http://localhost:5173/admin. You are sent back to the dashboard, and the API would answer 403.

## 5. API additions

| Method | URL | Who | Purpose |
|---|---|---|---|
| GET | `/api/notifications` | any user | `{ unreadCount, items }` (latest 30) |
| POST | `/api/notifications/{id}/read` | any user | mark one as read |
| POST | `/api/notifications/read-all` | any user | mark all as read |
| POST | `/api/notifications/announce` | Admin | `{ title, message }` sent to everyone |
| GET | `/api/chat/messages` | any user | last 50 chat messages |
| GET | `/api/users` | Admin | list users |
| GET | `/api/users/stats` | Admin | totals and online count |
| POST | `/api/users` | Admin | `{ username, fullName, password, role }` |
| PUT | `/api/users/{id}` | Admin | `{ fullName, role, isActive }` |
| POST | `/api/users/{id}/reset-password` | Admin | `{ newPassword }` |
| DELETE | `/api/users/{id}` | Admin | delete (not yourself) |
| WS | `/hubs/chat` | any user | SignalR hub: `SendMessage`, `Typing` → `ReceiveMessage`, `UserTyping`, `OnlineUsers`, `ReceiveNotification` |

Login now returns `{ token, id, username, fullName, role }`.
