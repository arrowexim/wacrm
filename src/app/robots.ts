import type { MetadataRoute } from 'next'

// Only the public pages are for search engines; the app itself stays out.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/$', '/privacy', '/terms', '/signup', '/login'], disallow: '/' }],
    sitemap: 'https://orchidbird.com/sitemap.xml',
  }
}
