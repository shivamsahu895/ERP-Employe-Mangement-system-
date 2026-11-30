import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import api from '../api/client.js'
import { useAuth } from './AuthContext.jsx'

const AiContext = createContext(null)

// Shares the AI assistant's state with the whole app:
//   status  -> { configured, model, canUse } from GET /api/ai/status
//   open / setOpen -> is the assistant panel visible?
//   askPrompt(text) -> open the panel and send a question (used by suggestion buttons)
export function AiProvider({ children }) {
  const { user } = useAuth()
  const [status, setStatus] = useState(null)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(null) // a question waiting to be sent when the panel opens

  const refresh = useCallback(() => {
    api.get('/ai/status').then(({ data }) => setStatus(data)).catch(() => setStatus(null))
  }, [])

  // Reload when the user's rights change (permissions array changes).
  const rightsKey = (user?.permissions || []).join(',')
  useEffect(refresh, [refresh, rightsKey])

  const askPrompt = (text) => {
    setPending(text)
    setOpen(true)
  }

  return (
    <AiContext.Provider value={{ status, refresh, open, setOpen, askPrompt, pending, clearPending: () => setPending(null) }}>
      {children}
    </AiContext.Provider>
  )
}

export const useAi = () => useContext(AiContext)
