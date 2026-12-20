// A "use client" line anywhere but first breaks the production build
// (Next.js rejects it), while tsc and the other tests stay green. This
// catches it before a deploy does.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) files(p, out)
    else if (/\.(tsx?|jsx?)$/.test(name) && !/\.test\./.test(name)) out.push(p)
  }
  return out
}

describe('"use client" directive', () => {
  it('comes before any import or code in every file that has it', () => {
    const bad: string[] = []
    for (const f of files(join(process.cwd(), 'src'))) {
      const src = readFileSync(f, 'utf8')
      const m = src.match(/^\s*['"]use client['"];?\s*$/m)
      if (!m || m.index === undefined) continue
      // Only comments and blank lines may come before it.
      const before = src.slice(0, m.index).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      if (before.trim()) bad.push(f)
    }
    expect(bad).toEqual([])
  })
})
