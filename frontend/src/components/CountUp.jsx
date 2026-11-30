import { useEffect, useState } from 'react'

// Animates a number from 0 up to `value` (used on the dashboard cards).
export default function CountUp({ value, duration = 900, format = (n) => Math.round(n) }) {
  const [shown, setShown] = useState(0)

  useEffect(() => {
    let frame
    const start = performance.now()
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3) // fast at first, slow at the end
      setShown(value * eased)
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return <>{format(shown)}</>
}
