// Rich text for the website builder, stored as a small markdown subset:
//   **bold**  *italic*  [label](link)  and lines starting "- " for bullets.
// It is parsed into plain data and rendered as React elements, never as
// HTML, so text from the editor can't inject markup into the public page.

import { cleanLink } from './doc'

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b'; c: Inline[] }
  | { t: 'i'; c: Inline[] }
  | { t: 'a'; href: string; c: Inline[] }
export type RichBlock = { t: 'p'; c: Inline[] } | { t: 'ul'; items: Inline[][] }

const TOKEN = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/g

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = []
  let last = 0
  TOKEN.lastIndex = 0
  const re = new RegExp(TOKEN.source, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) })
    const inner = (x: string) => (depth < 3 ? parseInline(x, depth + 1) : [{ t: 'text' as const, v: x }])
    if (m[1] !== undefined) out.push({ t: 'b', c: inner(m[1]) })
    else if (m[2] !== undefined) out.push({ t: 'i', c: inner(m[2]) })
    else {
      const href = cleanLink(m[4])
      out.push(href ? { t: 'a', href, c: inner(m[3]) } : { t: 'text', v: m[3] })
    }
    last = re.lastIndex
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) })
  return out
}

export function parseRich(src: string): RichBlock[] {
  const blocks: RichBlock[] = []
  const lines = (src || '').replace(/\r/g, '').split('\n')
  let para: string[] = []
  let list: Inline[][] | null = null
  const flushPara = () => {
    if (para.length) blocks.push({ t: 'p', c: parseInline(para.join('\n')) })
    para = []
  }
  const flushList = () => {
    if (list) blocks.push({ t: 'ul', items: list })
    list = null
  }
  for (const line of lines) {
    const bullet = /^\s*[-•]\s+(.*)$/.exec(line)
    if (bullet) {
      flushPara()
      ;(list ??= []).push(parseInline(bullet[1]))
    } else if (!line.trim()) {
      flushPara()
      flushList()
    } else {
      flushList()
      para.push(line)
    }
  }
  flushPara()
  flushList()
  return blocks
}

/** Plain words, for meta descriptions and previews. */
export function richToText(src: string): string {
  return (src || '').replace(/\*\*|\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*[-•]\s+/gm, '').replace(/\s+/g, ' ').trim()
}
