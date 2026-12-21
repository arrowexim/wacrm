import { describe, expect, it } from 'vitest'
import { cleanWidget, widgetSnippet } from './chat-widget'

const base = { link: 'https://wa.me/919884111108?text=Hi', name: 'Arrow Exim', greeting: 'Hello', button: 'Start chat', color: '#25D366', side: 'right' as const }

describe('chat widget', () => {
  it('keeps the visitor-facing text out of HTML', () => {
    const code = widgetSnippet({ ...base, name: '</script><img src=x onerror=alert(1)>' })
    expect(code.match(/<\/script>/g)).toHaveLength(1)
    expect(code).not.toContain('<img')
    expect(code).toContain('textContent')
  })
  it('falls back for bad colour and link', () => {
    const c = cleanWidget({ ...base, color: 'red;}', link: 'javascript:alert(1)' })
    expect(c.color).toBe('#25D366')
    expect(c.link).toBe('https://wa.me/')
  })
  it('runs as a script', () => {
    const js = widgetSnippet(base).replace(/^[\s\S]*?<script>/, '').replace(/<\/script>\s*$/, '')
    expect(() => new Function('document', js)).not.toThrow()
  })
})
