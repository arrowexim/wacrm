// Crawlers that copy websites to train AI models or to resell scraped data.
// OrchidBird stores keep them out: robots.txt asks them to stay away, and the
// ones that ignore it are refused at the door. AI search assistants that only
// look a page up to answer a shopper (ChatGPT search, Claude, Perplexity) are
// not on this list, so stores still show up in AI answers.

export const AI_TRAINING_BOTS = [
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'Bytespider',
  'meta-externalagent',
  'FacebookBot',
  'cohere-ai',
  'cohere-training-data-crawler',
  'Diffbot',
  'omgili',
  'omgilibot',
  'ImagesiftBot',
  'Timpibot',
  'img2dataset',
  'PetalBot',
] as const

/** AI search assistants that fetch a page to answer a shopper: allowed when the store lets AI read it. */
export const AI_SEARCH_BOTS = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User'] as const

// Google-Extended and Applebot-Extended are robots.txt names only (they crawl
// as Googlebot / Applebot), so they are left out of the user-agent check.
const AGENT = new RegExp(AI_TRAINING_BOTS.filter((b) => !b.endsWith('-Extended')).map((b) => b.replace(/[-]/g, '\\-')).join('|'), 'i')

/** True when a request comes from an AI training or data scraper. */
export const isAiScraper = (userAgent: string | null | undefined) => !!userAgent && AGENT.test(userAgent)
