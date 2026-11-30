import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import * as signalR from '@microsoft/signalr'
import api from '../api/client.js'
import { useAuth } from './AuthContext.jsx'

const RealtimeContext = createContext(null)

// Opens ONE SignalR connection for the whole app and shares:
// notifications, chat messages, online users, typing indicator and pop-up toasts.
export function RealtimeProvider({ children }) {
  const { user, refreshUser } = useAuth()
  const connectionRef = useRef(null)
  const chatOpenRef = useRef(false) // is the Chat page on screen right now?

  const [status, setStatus] = useState('connecting')
  const [notifications, setNotifications] = useState([])
  const [unread, setUnread] = useState(0)
  const [messages, setMessages] = useState([])
  const [unreadChat, setUnreadChat] = useState(0)
  const [onlineUsers, setOnlineUsers] = useState([])
  const [typingName, setTypingName] = useState('')
  const [toasts, setToasts] = useState([])

  // Small pop-up in the corner that disappears after 4 seconds.
  const showToast = useCallback((title, message, type = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((list) => [...list, { id, title, message, type }])
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4000)
  }, [])

  useEffect(() => {
    // 1) Load what already happened (history) with normal HTTP requests.
    api.get('/notifications').then(({ data }) => {
      setNotifications(data.items)
      setUnread(data.unreadCount)
    }).catch(() => {})
    // Chat history needs the "chat.use" right; without it the API answers 403 and we keep an empty list.
    api.get('/chat/messages').then(({ data }) => setMessages(data)).catch(() => setMessages([]))

    // 2) Open the live connection. The token goes in the URL because WebSockets have no headers.
    const connection = new signalR.HubConnectionBuilder()
      .withUrl(import.meta.env.VITE_HUB_URL, { accessTokenFactory: () => localStorage.getItem('token') })
      .withAutomaticReconnect() // retry automatically if the network drops
      .configureLogging(signalR.LogLevel.Warning)
      .build()

    // 3) What to do when the server pushes something.
    connection.on('ReceiveNotification', (n) => {
      setNotifications((list) => [n, ...list].slice(0, 30))
      setUnread((c) => c + 1)
      showToast(n.title, n.message, n.type)
    })

    let typingTimer
    connection.on('ReceiveMessage', (m) => {
      setMessages((list) => [...list, m])
      setTypingName('')
      if (m.senderId !== user.id && !chatOpenRef.current) {
        setUnreadChat((c) => c + 1)
        showToast(`💬 ${m.senderName}`, m.text, 'chat')
      }
    })
    connection.on('OnlineUsers', setOnlineUsers)

    // The admin changed MY rights: reload them so the menu, pages and buttons update instantly.
    connection.on('PermissionsChanged', async () => {
      await refreshUser()
      showToast('Access updated', 'Your user rights were changed by the administrator.', 'info')
      api.get('/chat/messages').then(({ data }) => setMessages(data)).catch(() => setMessages([]))
    })
    connection.on('UserTyping', (name) => {
      setTypingName(name)
      clearTimeout(typingTimer)
      typingTimer = setTimeout(() => setTypingName(''), 2500)
    })

    connection.onreconnecting(() => setStatus('reconnecting'))
    connection.onreconnected(() => setStatus('connected'))
    connection.onclose(() => setStatus('disconnected'))

    connection
      .start()
      .then(() => setStatus('connected'))
      .catch(() => setStatus('disconnected'))
    connectionRef.current = connection

    // 4) Clean up when the user logs out / leaves.
    return () => {
      clearTimeout(typingTimer)
      connection.stop()
    }
  }, [user.id, showToast, refreshUser])

  async function sendMessage(text) {
    await connectionRef.current.invoke('SendMessage', text)
  }

  // Tell others "I'm typing" at most once every 2 seconds.
  const lastTyping = useRef(0)
  function notifyTyping() {
    if (Date.now() - lastTyping.current < 2000 || connectionRef.current?.state !== 'Connected') return
    lastTyping.current = Date.now()
    connectionRef.current.invoke('Typing').catch(() => {})
  }

  async function markRead(id) {
    const n = notifications.find((x) => x.id === id)
    if (!n || n.isRead) return
    await api.post(`/notifications/${id}/read`)
    setNotifications((list) => list.map((x) => (x.id === id ? { ...x, isRead: true } : x)))
    setUnread((c) => Math.max(0, c - 1))
  }

  async function markAllRead() {
    await api.post('/notifications/read-all')
    setNotifications((list) => list.map((x) => ({ ...x, isRead: true })))
    setUnread(0)
  }

  // The Chat page calls this when it opens/closes, so we know when to count unread messages.
  const setChatOpen = useCallback((open) => {
    chatOpenRef.current = open
    if (open) setUnreadChat(0)
  }, [])

  const value = {
    status, notifications, unread, markRead, markAllRead,
    messages, sendMessage, unreadChat, setChatOpen, onlineUsers, typingName, notifyTyping,
    toasts, showToast,
  }
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>
}

export const useRealtime = () => useContext(RealtimeContext)
