import { describe, expect, it } from 'vitest'
import { cleanDomain, isAppHost } from './domains'

describe('cleanDomain', () => {
  it('cleans what merchants paste', () => {
    expect(cleanDomain('https://Shop.Example.com/path?x=1')).toBe('shop.example.com')
    expect(cleanDomain('www.brand.co.uk.')).toBe('www.brand.co.uk')
  })
  it('refuses non-domains and our own hosts', () => {
    expect(cleanDomain('localhost')).toBeNull()
    expect(cleanDomain('not a domain')).toBeNull()
    expect(cleanDomain('crm.arrowexim.com')).toBeNull()
    expect(cleanDomain('-bad.com')).toBeNull()
  })
})

describe('isAppHost', () => {
  it('treats the app and dev hosts as ours', () => {
    expect(isAppHost('crm.arrowexim.com')).toBe(true)
    expect(isAppHost('localhost:3000')).toBe(true)
    expect(isAppHost('127.0.0.1')).toBe(true)
    expect(isAppHost('shop.example.com')).toBe(false)
  })
})

describe('isRootDomain', async () => {
  const { isRootDomain } = await import('./domains')
  it('tells a root domain from a subdomain', () => {
    expect(isRootDomain('thehumanhairstore.com')).toBe(true)
    expect(isRootDomain('brand.co.uk')).toBe(true)
    expect(isRootDomain('www.thehumanhairstore.com')).toBe(false)
    expect(isRootDomain('shop.brand.co.uk')).toBe(false)
  })
})
