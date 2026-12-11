// Display fonts for website themes, self-hosted by next/font so the
// public store makes no request to Google. Applied as CSS variables.
import { Instrument_Serif, Outfit } from 'next/font/google'

export const displaySerif = Instrument_Serif({ subsets: ['latin'], weight: '400', variable: '--font-site-serif', display: 'swap' })
export const displaySans = Outfit({ subsets: ['latin'], variable: '--font-site-sans', display: 'swap' })
export const siteFontVars = `${displaySerif.variable} ${displaySans.variable}`
