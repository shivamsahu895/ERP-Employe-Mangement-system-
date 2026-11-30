import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import api from '../api/client.js'

const AuthContext = createContext(null)

// Keeps "who is logged in" and "what may they do" in one place.
// Any component can use:  const { user, can } = useAuth()
export function AuthProvider({ children }) {
  // Start from localStorage so a page refresh keeps you logged in.
  const [user, setUser] = useState(() => {
    const saved = JSON.parse(localStorage.getItem('user') || 'null')
    // Sessions saved by an older version have no id/fullName: ask the user to log in again.
    return saved?.id ? saved : null
  })

  function saveUser(data) {
    const me = {
      id: data.id, username: data.username, fullName: data.fullName, role: data.role, permissions: data.permissions || [],
      employeeId: data.employeeId ?? null, isManager: !!data.isManager, hasAvatar: !!data.hasAvatar,
      avatarVersion: Date.now(), // changes after a new photo, so the browser reloads the image
    }
    localStorage.setItem('user', JSON.stringify(me))
    setUser(me)
  }

  async function login(username, password) {
    const { data } = await api.post('/auth/login', { username, password })
    localStorage.setItem('token', data.token)
    saveUser(data)
  }

  function logout() {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setUser(null)
  }

  // Ask the server for my latest name, role and rights (the admin may have changed them).
  const refreshUser = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me')
      saveUser(data)
    } catch {
      /* 401 is handled by the axios interceptor (goes to the login page) */
    }
  }, [])

  // Once when the app starts (if logged in): make sure the rights are up to date.
  const loggedIn = !!user
  useEffect(() => {
    if (loggedIn) refreshUser()
  }, [loggedIn, refreshUser])

  // can('employees.edit') -> true / false.  can(P.A, P.B) -> true if the user has ANY of them.
  const can = useCallback(
    (...permissions) => {
      if (!user) return false
      const mine = user.permissions
      if (!mine) return user.role === 'Admin' // old saved session, before rights were loaded
      return permissions.some((p) => mine.includes(p))
    },
    [user],
  )

  return <AuthContext.Provider value={{ user, login, logout, refreshUser, can }}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
