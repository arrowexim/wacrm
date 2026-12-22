import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import en from '../../../messages/en.json'
import { MIN_PASSWORD } from '@/lib/auth/password'
import { TOOL_COUNT } from './landing'

describe('numbers in fixed texts', () => {
  it('sharing pictures and the sign-in picture name the real tool count', () => {
    // The pictures have the number drawn in: when this fails, redraw them too.
    for (const f of ['src/app/opengraph-image.alt.txt', 'src/app/twitter-image.alt.txt', 'src/app/(auth)/layout.tsx']) {
      expect(readFileSync(f, 'utf8'), f).toContain(`${TOOL_COUNT} tools on web and mobile`)
    }
  })
  it('password texts name the real minimum', () => {
    expect(JSON.stringify(en).match(/at least \d+ characters/gi)).toEqual(expect.arrayContaining([`at least ${MIN_PASSWORD} characters`]))
    expect(JSON.stringify(en)).not.toContain('at least 6 characters')
  })
})
