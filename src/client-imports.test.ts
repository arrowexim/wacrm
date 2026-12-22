// Browser components must never pull in server-only code (node:crypto,
// fs…): the build fails on Hostinger even though type checks pass. This
// follows every non-type import from each "use client" file.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : []
})
const resolve = (from: string, spec: string) => {
  const base = spec.startsWith('@/') ? join('src', spec.slice(2)) : spec.startsWith('.') ? normalize(join(dirname(from), spec)) : null
  if (!base) return null
  return ['.ts', '.tsx', '/index.ts', '/index.tsx', ''].map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile()) ?? null
}
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm
const SERVER = /^(node:|fs$|crypto$|dns$|path$|child_process$)/

describe('browser code', () => {
  it('never imports server-only modules', () => {
    const bad: string[] = []
    for (const c of files('src').filter((f) => /^\s*['"]use client['"]/.test(readFileSync(f, 'utf8').slice(0, 200)))) {
      const seen = new Set<string>()
      const stack: [string, string[]][] = [[c, [c]]]
      while (stack.length) {
        const [f, path] = stack.pop()!
        if (seen.has(f)) continue
        seen.add(f)
        for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) {
          if (SERVER.test(m[1])) bad.push([...path, m[1]].join(' > '))
          else {
            const r = resolve(f, m[1])
            if (r) stack.push([r, [...path, r]])
          }
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
  })
})
