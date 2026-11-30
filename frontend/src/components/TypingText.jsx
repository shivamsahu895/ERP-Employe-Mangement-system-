import { useEffect, useState } from 'react'

// Types `text` one letter at a time with a blinking cursor, then calls onDone().
export default function TypingText({ text, speed = 70, onDone }) {
  const [count, setCount] = useState(0) // how many letters are visible

  useEffect(() => {
    if (count >= text.length) {
      onDone?.()
      return
    }
    // Show one more letter after `speed` milliseconds.
    const timer = setTimeout(() => setCount(count + 1), speed)
    return () => clearTimeout(timer)
  }, [count, text, speed, onDone])

  return (
    <span aria-label={text}>
      {text.slice(0, count)}
      <span className="ml-1 inline-block w-[3px] animate-blink bg-white align-middle" style={{ height: '0.9em' }} />
    </span>
  )
}
