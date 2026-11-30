import { useEffect, useState } from 'react'
import api from '../api/client.js'
import { initials } from '../utils/format.js'

// Profile photo of a user, or their initials when there is no photo.
// Photos need the login token, so they are fetched with axios and cached as blob URLs.
const cache = new Map() // key "userId:version" -> blob URL (shared by every Avatar on the page)

export default function Avatar({ userId, name, hasAvatar, version = 0, size = 'h-9 w-9', className = '' }) {
  const key = `${userId}:${version}`
  const [url, setUrl] = useState(hasAvatar ? cache.get(key) || null : null)

  useEffect(() => {
    if (!hasAvatar || !userId) {
      setUrl(null)
      return
    }
    if (cache.has(key)) {
      setUrl(cache.get(key))
      return
    }
    let alive = true
    api.get(`/users/${userId}/avatar`, { responseType: 'blob' })
      .then((res) => {
        const u = URL.createObjectURL(res.data)
        cache.set(key, u)
        if (alive) setUrl(u)
      })
      .catch(() => alive && setUrl(null))
    return () => { alive = false }
  }, [userId, hasAvatar, key])

  return url ? (
    <img src={url} alt={name} className={`${size} shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800 ${className}`} aria-label={name}>
      {initials(name)}
    </span>
  )
}
