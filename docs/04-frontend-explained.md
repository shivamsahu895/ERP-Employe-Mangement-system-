# 04 – Frontend Explained (React + Vite + Tailwind)

Folder: `frontend/`.

## React in 60 seconds

- A **component** is a JavaScript function that returns HTML-like code (**JSX**). `<Login />` shows the login page.
- **State** (`useState`) is data the component remembers. When state changes, the screen updates itself.
- **`useEffect`** runs code at certain moments – e.g. "when the page opens, load employees".
- **Props** pass data into a component: `<Modal title="Edit" />`.

## What is Vite?

The development tool. `npm run dev` starts a fast local server at http://localhost:5173 and refreshes the browser when you save a file. `npm run build` produces the final files in `dist/`.

## Folder layout

```
frontend/
├─ .env                  API address (VITE_API_URL)
├─ index.html            the single HTML page; React fills <div id="root">
├─ vite.config.js        Vite + Tailwind plugins
└─ src/
   ├─ main.jsx           starting point
   ├─ App.jsx            list of all URLs (routes)
   ├─ index.css          imports Tailwind
   ├─ api/client.js      axios setup (talks to the backend)
   ├─ context/AuthContext.jsx   "who is logged in"
   ├─ routes/ProtectedRoute.jsx guard for private pages
   ├─ layouts/MainLayout.jsx    sidebar + top bar
   ├─ components/        Modal.jsx, ui.jsx (Button, Field, Badge...)
   └─ pages/             Login, Dashboard, Employees, Departments, Attendance, Salary
```

## 1. Styling with Tailwind – and how responsiveness works

Tailwind gives small class names you put directly on elements:

```jsx
<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
```

- `grid gap-4` – a grid with spacing.
- **Mobile-first**: classes with no prefix apply to *all* screens (1 column on a phone).
- `sm:` applies from 640px up, `md:` 768px, `lg:` 1024px, `xl:` 1280px. So this grid is 1 column → 2 columns on tablet → 4 columns on desktop.

Hide/show per screen size (used for tables vs cards):

```jsx
<div className="hidden md:block"> ...table... </div>   {/* hidden on phones */}
<div className="md:hidden">       ...cards... </div>   {/* hidden on tablet+ */}
```

Setup: `vite.config.js` has the `tailwindcss()` plugin and `src/index.css` contains `@import "tailwindcss";`.

## 2. Starting point: main.jsx

```jsx
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider>
      <App />
    </AuthProvider>
  </BrowserRouter>
)
```

- `BrowserRouter` – enables URLs like `/employees` without page reloads.
- `AuthProvider` – makes the logged-in user available to every component.

## 3. Routes: App.jsx

```jsx
<Routes>
  <Route path="/login" element={<Login />} />
  <Route element={<ProtectedRoute />}>          {/* guard */}
    <Route element={<MainLayout />}>            {/* sidebar + header */}
      <Route path="/" element={<Dashboard />} />
      <Route path="/employees" element={<Employees />} />
      ...
```

Routes nest: a page inside `ProtectedRoute` and `MainLayout` is shown inside the layout's `<Outlet />`.

## 4. Talking to the backend: api/client.js

```js
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})
```

- `import.meta.env.VITE_API_URL` reads `.env` → `http://localhost:5000/api`. If your API runs elsewhere, change only `.env` (restart `npm run dev`).
- The **request interceptor** adds the JWT to every call automatically, so pages never handle it.
- The **response interceptor** sends you to `/login` if the server answers `401` (token missing/expired).
- `errorMessage(err)` converts an error into text to show the user.

Usage in any page: `const { data } = await api.get('/employees')`.

## 5. Login state: context/AuthContext.jsx

```jsx
async function login(username, password) {
  const { data } = await api.post('/auth/login', { username, password })
  localStorage.setItem('token', data.token)
  setUser({ username: data.username, role: data.role })
}
```

- Calls the backend, saves the token in **localStorage** (survives refresh), stores the user in state.
- `useAuth()` returns `{ user, login, logout }` for any component.
- `ProtectedRoute` checks `user`: if empty → `<Navigate to="/login" />`.

## 6. Layout: layouts/MainLayout.jsx

- The layout is Amazon-style: one dark header bar with the **☰** hamburger, the logo, the theme picker, 🔔, 💬 and "Hello, name". There are no other navigation links in the header.
- `const [open, setOpen] = useState(false)` tracks whether the side panel is open. The **☰** button opens it on every screen size.
- Colours use `brand-*` classes so the theme can change. See [chapter 08 → Multiple themes](08-realtime-chat-notifications-admin.md#multiple-themes-navy--white-and-gold--creamy-white).
- The panel uses `fixed ... -translate-x-full` when closed and `translate-x-0` when open, so it slides in. A dark overlay, the ✕ button, or **Esc** closes it.
- `NavLink` highlights the current page.
- Full details are in [08 – Real-time chat, notifications, admin & new UI](08-realtime-chat-notifications-admin.md).

## 7. A page in detail: Employees.jsx

```jsx
const [items, setItems] = useState([])        // list shown on screen
const [search, setSearch] = useState('')      // search box text

useEffect(() => { load() }, [search, departmentId])   // reload when these change

async function load() {
  const { data } = await api.get('/employees', { params: { search, departmentId: departmentId || undefined } })
  setItems(data)
}
```

- `params` becomes `?search=...&departmentId=...` in the URL.
- **Add/Edit form**: `form` state is `null` (modal closed) or an object (modal open with those values). `save()` calls `api.put(...)` when `form.id` exists, otherwise `api.post(...)`, then closes the modal and reloads.
- **Controlled inputs**: `value={form.firstName} onChange={set('firstName')}` – React holds the value, so state is always up to date.
- **Delete**: `window.confirm(...)` then `api.delete('/employees/ID')`.
- Table + cards: the same `items.map(...)` is rendered twice, once per layout.

## 8. The other pages (same patterns)

| Page | Notes |
|---|---|
| `Login.jsx` | Form → `login()` → `navigate('/')`. Split screen and animations. See "The login page" below. |
| `Dashboard.jsx` | Animated greeting banner, then one `GET /dashboard/summary` for the count-up stat cards, department bars, online users and recent activity. |
| `Chat.jsx` / `AdminPanel.jsx` | See [chapter 08](08-realtime-chat-notifications-admin.md). |
| `Departments.jsx` | Card grid + modal form. Shows the backend's message if deletion is blocked. |
| `Attendance.jsx` | Date picker; one row per employee with 4 status buttons; "Mark all present" sends one POST per unmarked employee. |
| `Salary.jsx` | Month/year picker, *Generate salaries*, edit allowances/deductions, *Mark paid*. Paid rows are locked. |

### The login page (`pages/Login.jsx`)

**Layout:**
- **Desktop (≥1024px):** split screen. On the left is an animated navy panel: a moving gradient, floating shapes, a rotating headline word, and a feature list that slides in one item at a time. On the right is a white form panel.
- **Phones and tablets:** the navy animated background fills the screen, with a white card in the middle.

**Standard sizes:**
- The form is at most **400px** wide (`max-w-100`).
- Inputs and the button are **44px** tall (`h-11`). That is the usual minimum size for something you tap with a finger.
- Text in the inputs is **15px**.

**Show / hide password:** the only change is the input's `type`:

```jsx
const [showPassword, setShowPassword] = useState(false)

<input type={showPassword ? 'text' : 'password'} ... />
<button type="button" onClick={() => setShowPassword(!showPassword)}
        aria-label={showPassword ? 'Hide password' : 'Show password'}>
  <SvgIcon name={showPassword ? 'eyeOff' : 'eye'} />
</button>
```

The button needs `type="button"`. Without it, a button inside a form acts as **submit** and would try to log in.

**Other details:**
- **Caps Lock warning:** `e.getModifierState('CapsLock')` is checked while you type the password.
- **Wrong password:** the error box shakes (`animate-shake`) and the password field is cleared. `key={shakeKey}` replays the shake on every failed attempt.
- **Remember username:** the username is saved in `localStorage` and filled in automatically next time. The password is **never** saved.
- **Loading state:** a spinner appears and the button is disabled while waiting for the API.
- **Browser autofill:** `autoComplete="username"` and `"current-password"` let password managers fill the form.
- **Icons:** they are small inline SVGs, so no icon library is needed.

## 9. Shared components

- `Modal.jsx` – popup; on phones it slides up from the bottom (`items-end`), on larger screens it is centered.
- `components/ui.jsx` – `Button` (variants), `Field` (label + input), `Badge` (coloured status), `PageHeader`, `Alert`, and `money()` which formats numbers as ₹.

## 10. Changing things

- **New page**: create `pages/Foo.jsx`, add `<Route path="/foo" element={<Foo />} />` in `App.jsx`, add an entry to `links` in `MainLayout.jsx`.
- **Change colours**: replace `indigo` with another Tailwind colour (e.g. `emerald`) in class names.
- **API on another port**: edit `.env`, and add the new website address to `Cors:AllowedOrigins` in the backend.

Next: [05 – API reference](05-api-reference.md)
