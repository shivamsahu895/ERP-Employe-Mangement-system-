import axios from 'axios'

// One axios instance used by every page. baseURL comes from the .env file.
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL })

// Before every request: attach the saved JWT token.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// After every response: if the server says 401 (not logged in / token expired), go to login.
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config.url.includes('/auth/login')) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  },
)

// Turns an API error into a readable message for the user.
export function errorMessage(err) {
  const data = err.response?.data
  if (data?.message) return data.message
  if (data?.errors) return Object.values(data.errors).flat().join(' ')
  if (!err.response) return 'Cannot reach the server. Is the API running?'
  if (err.response.status === 403) return "You don't have permission to do this. Ask your administrator for access."
  return 'Something went wrong'
}

export default api
