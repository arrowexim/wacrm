import { describe, expect, it } from 'vitest'
import { isAiScraper } from './ai-scrapers'

describe('AI scrapers', () => {
  it('knows training crawlers and leaves shoppers, Google and AI search alone', () => {
    expect(isAiScraper('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)')).toBe(true)
    expect(isAiScraper('CCBot/2.0 (https://commoncrawl.org/faq/)')).toBe(true)
    expect(isAiScraper('Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)')).toBe(true)
    expect(isAiScraper('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toBe(false)
    expect(isAiScraper('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).toBe(false)
    expect(isAiScraper('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)')).toBe(false)
    expect(isAiScraper(null)).toBe(false)
  })
})
