import { describe, expect, it } from 'vitest'
import { isOpenPath } from './plan-gate'

describe('isOpenPath', () => {
  it('keeps settings and the phone menu open after a plan ends', () => {
    expect(isOpenPath('/settings')).toBe(true)
    expect(isOpenPath('/settings/billing')).toBe(true)
    expect(isOpenPath('/app/more')).toBe(true)
  })
  it('locks the rest of the app', () => {
    expect(isOpenPath('/inbox')).toBe(false)
    expect(isOpenPath('/app')).toBe(false)
    expect(isOpenPath('/settingsx')).toBe(false)
  })
})
