import { Link } from 'react-router-dom'

// A tiny, SAFE markdown renderer for AI answers.
// It builds React elements (never raw HTML), so text from the AI can't inject scripts.
// Supports: **bold**, `code`, "- " / "1. " lists, "### " headings, and app links like /leave.

function inline(text, keyBase) {
  // Split into **bold**, `code` and /app-paths; everything else stays plain text.
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\w/])\/(?:leave|tasks|documents|reports|employees|departments|attendance|salary|chat|notifications|admin)(?:\?[\w=&-]*)?)/g)
  return parts.map((p, i) => {
    const key = `${keyBase}-${i}`
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={key}>{p.slice(2, -2)}</strong>
    if (/^`[^`]+`$/.test(p)) return <code key={key} className="rounded bg-slate-100 px-1 text-[0.9em]">{p.slice(1, -1)}</code>
    if (/^\/[a-z]/.test(p)) return <Link key={key} to={p} className="font-medium text-brand-700 underline underline-offset-2">{p}</Link>
    return p
  })
}

export default function Markdown({ text }) {
  const lines = text.split('\n')
  const out = []
  let list = null // { ordered, items }

  const flush = () => {
    if (!list) return
    const Tag = list.ordered ? 'ol' : 'ul'
    out.push(
      <Tag key={`l${out.length}`} className={`my-1 space-y-0.5 pl-5 ${list.ordered ? 'list-decimal' : 'list-disc'}`}>
        {list.items.map((it, i) => <li key={i}>{inline(it, `li${out.length}-${i}`)}</li>)}
      </Tag>,
    )
    list = null
  }

  lines.forEach((raw, i) => {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (bullet || numbered) {
      const ordered = !!numbered
      if (list && list.ordered !== ordered) flush()
      list = list || { ordered, items: [] }
      list.items.push((bullet || numbered)[1])
      return
    }
    flush()
    const heading = line.match(/^#{1,4}\s+(.*)$/)
    if (heading) out.push(<p key={i} className="mt-2 font-semibold text-slate-900">{inline(heading[1], `h${i}`)}</p>)
    else if (line.trim() === '') out.push(<div key={i} className="h-2" />)
    else out.push(<p key={i}>{inline(line, `p${i}`)}</p>)
  })
  flush()
  return <div className="space-y-0.5 break-words text-sm leading-relaxed">{out}</div>
}
