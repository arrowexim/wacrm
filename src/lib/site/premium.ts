// Premium themes: each comes with its own demo brand, demo products and
// photos (made for OrchidBird, stored in public/themes/<id>/), so a buyer
// browsing the theme library sees a finished store, not a blank one.
// Everything here is sample content the owner replaces: demo prices are
// labelled as sample prices and there are no reviews or claims.

import { MORE_COPY, MORE_DEMO, MORE_IDS } from './premium-more'
import { BEAUTY_COPY, BEAUTY_DEMO, BEAUTY_IDS } from './premium-beauty'
import { OWN_PHOTO_SETS } from './palette-products'
import { PALETTE_IDS, PALETTES, paletteCopy, paletteDemo, type PaletteId } from './premium-palettes'

const NEW_IDS = ['hearth', 'ember', 'kinetic', 'aurum', 'volt', 'verdant'] as const
/** Every theme is premium: new ones first, then the original nine. */
export const PREMIUM_IDS = [...PALETTE_IDS, ...NEW_IDS, ...BEAUTY_IDS, ...MORE_IDS] as const
export type PremiumId = (typeof PREMIUM_IDS)[number]

const APP = (process.env.NEXT_PUBLIC_APP_URL || 'https://orchidbird.com').replace(/\/+$/, '')

/** Photos a palette theme has of its own; the rest come from its base theme's set. */
export const PALETTE_OWN_PHOTOS: Partial<Record<PaletteId, readonly string[]>> = Object.fromEntries(PALETTE_IDS.map((id) => [id, OWN_PHOTO_SETS.includes(id) ? ['hero', 'hero-2', 'story', 'feature', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'] : ['hero']]))

/** Folder a theme's photo file lives in. */
export function photoFolder(id: PremiumId, file: string): string {
  if (!(id in PALETTES)) return id
  const own = PALETTE_OWN_PHOTOS[id as PaletteId] ?? []
  return own.includes(file) ? id : PALETTES[id as PaletteId].base
}

/** Absolute link to one of a premium theme's photos (theme sections only keep https links). */
export function themeImage(id: PremiumId, file: string): string {
  return `${APP}/themes/${photoFolder(id, file)}/${file}.jpg`
}

export function isPalette(id: string): id is PaletteId {
  return id in PALETTES
}

export interface DemoProduct {
  name: string
  category: string
  price: number
  description: string
  options?: string[]
}

export interface PremiumDemo {
  brand: string
  products: DemoProduct[]
}

const NEW_DEMO: Record<(typeof NEW_IDS)[number], PremiumDemo> = {
  hearth: {
    brand: 'Hearth & Co.',
    products: [
      { name: 'Speckled Stoneware Vase', category: 'Ceramics', price: 58, description: 'Thrown by hand and finished in a soft cream glaze. Each one is a little different.', options: ['Small', 'Large'] },
      { name: 'Chunky Wool Throw', category: 'Textiles', price: 129, description: 'A heavy knit in undyed wool, made to live on the end of the sofa.', options: ['Oatmeal', 'Charcoal'] },
      { name: 'Terracotta Mug Set of 4', category: 'Ceramics', price: 64, description: 'Four everyday mugs in warm earth glazes. Dishwasher safe.' },
      { name: 'Oak Side Table', category: 'Furniture', price: 289, description: 'Solid oak with tapered legs and an oiled finish. Arrives ready to use.' },
      { name: 'Brass Table Lamp', category: 'Lighting', price: 175, description: 'Brushed brass base with a linen shade for a soft, warm light.' },
      { name: 'Amber Soy Candle', category: 'Home fragrance', price: 34, description: 'Hand-poured soy wax in a reusable amber jar. Around 45 hours of burn time.', options: ['Fig & Cedar', 'Linen', 'Smoked Vanilla'] },
    ],
  },
  ember: {
    brand: 'Ember Roasters',
    products: [
      { name: 'House Blend', category: 'Coffee', price: 18, description: 'Chocolate, caramel and a little citrus. Our everyday coffee, roasted every week.', options: ['250 g', '1 kg'] },
      { name: 'Midnight Espresso', category: 'Coffee', price: 21, description: 'A dark, syrupy roast built for espresso and milk drinks.', options: ['250 g', '1 kg'] },
      { name: 'Ceramic Pour-Over Dripper', category: 'Brewing gear', price: 32, description: 'A classic cone dripper for a clean, bright cup at home.' },
      { name: 'Espresso Cup Pair', category: 'Brewing gear', price: 28, description: 'Two handmade espresso cups with saucers, in a dark speckled glaze.' },
      { name: 'Walnut Hand Grinder', category: 'Brewing gear', price: 89, description: 'Steel burrs and a walnut handle. Adjusts from espresso to French press.' },
      { name: 'Cold Brew Bottle', category: 'Ready to drink', price: 6, description: 'Steeped for 18 hours, smooth and naturally sweet. Keep chilled.' },
    ],
  },
  kinetic: {
    brand: 'Kinetic',
    products: [
      { name: 'Aero Runner', category: 'Footwear', price: 145, description: 'A light, springy running shoe with a grippy outsole for road and track.', options: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10'] },
      { name: 'Core Leggings', category: 'Women', price: 68, description: 'High-waisted, squat-proof and quick drying, with a hidden key pocket.', options: ['XS', 'S', 'M', 'L'] },
      { name: 'Vent Training Tee', category: 'Men', price: 42, description: 'Breathable mesh panels keep you cool when the session heats up.', options: ['S', 'M', 'L', 'XL'] },
      { name: 'Studio Zip Hoodie', category: 'Men', price: 89, description: 'Soft brushed fleece for warm-ups and the walk home.', options: ['S', 'M', 'L', 'XL'] },
      { name: 'Insulated Bottle 750 ml', category: 'Gear', price: 32, description: 'Keeps water cold for 24 hours. Leak-proof lid.' },
      { name: 'Gym Duffel', category: 'Gear', price: 75, description: 'Tough nylon with a separate shoe pocket and padded strap.' },
    ],
  },
  aurum: {
    brand: 'Aurum',
    products: [
      { name: 'Golden Hoop Earrings', category: 'Earrings', price: 320, description: 'Bold, lightweight hoops in 18k gold vermeil.' },
      { name: 'Soleil Pendant Necklace', category: 'Necklaces', price: 410, description: 'A fine gold chain with a small round pendant. Adjustable length.', options: ['40 cm', '45 cm'] },
      { name: 'Signet Ring', category: 'Rings', price: 380, description: 'Polished gold signet, ready to engrave with your initials.', options: ['Size 5', 'Size 6', 'Size 7', 'Size 8'] },
      { name: 'Diamond Tennis Bracelet', category: 'Bracelets', price: 2450, description: 'A continuous line of lab-grown diamonds set in yellow gold.' },
      { name: 'Pearl Studs', category: 'Earrings', price: 180, description: 'Freshwater pearls on gold posts. Everyday elegance.' },
      { name: 'Trio Stacking Rings', category: 'Rings', price: 260, description: 'Three thin bands in yellow, rose and white gold. Wear together or apart.', options: ['Size 5', 'Size 6', 'Size 7', 'Size 8'] },
    ],
  },
  volt: {
    brand: 'Volt',
    products: [
      { name: 'Volt Buds Pro', category: 'Audio', price: 129, description: 'Active noise cancelling, 30 hours with the case, and a fit you forget about.', options: ['White', 'Black'] },
      { name: 'Volt Studio Headphones', category: 'Audio', price: 249, description: 'Over-ear, wireless, with deep bass and 40 hours of playback.' },
      { name: 'Pulse Smartwatch', category: 'Wearables', price: 199, description: 'Heart rate, sleep and workouts on a bright always-on screen.', options: ['40 mm', '44 mm'] },
      { name: 'Boom Mini Speaker', category: 'Audio', price: 79, description: 'Room-filling sound that fits in a bag. Splash proof.' },
      { name: 'PowerCell 20K', category: 'Charging', price: 49, description: 'Charges a phone four times over. Fast USB-C in and out.' },
      { name: 'Keys75 Mechanical Keyboard', category: 'Desk setup', price: 119, description: 'Compact, hot-swappable switches, wireless or wired.' },
    ],
  },
  verdant: {
    brand: 'Verdant',
    products: [
      { name: 'Daily Glow Serum', category: 'Serums', price: 38, description: 'Vitamin C and niacinamide for brighter, even-looking skin.', options: ['30 ml', '50 ml'] },
      { name: 'Cloud Moisturiser', category: 'Moisturisers', price: 34, description: 'A light whipped cream that hydrates without feeling heavy.' },
      { name: 'Gentle Gel Cleanser', category: 'Cleansers', price: 22, description: 'Washes away the day without stripping. Fragrance free.' },
      { name: 'Rosehip Face Oil', category: 'Serums', price: 29, description: 'Cold-pressed rosehip and squalane for a soft, dewy finish.' },
      { name: 'Green Clay Mask', category: 'Masks', price: 26, description: 'Ten minutes, twice a week, for clearer-looking pores.' },
      { name: 'Botanical Body Lotion', category: 'Body', price: 24, description: 'Shea butter and aloe for all-day softness.' },
    ],
  },
}

/** Product photo for the n-th demo product (1-based files p1..p6). */
export const productImage = (id: PremiumId, i: number) => themeImage(id, `p${i + 1}`)

export function isPremium(id: string): id is PremiumId {
  return (PREMIUM_IDS as readonly string[]).includes(id)
}

/** The words for every section of a premium theme (all sample copy). */
export interface PremiumCopy {
  announce: string[]
  slides: { heading: string; text: string; button: string }[]
  badges: [string, string][]
  categories: string
  best: string
  fresh: string
  spotlight: string
  story: { heading: string; text: string; button: string }
  feature: { heading: string; text: string; button: string }
  columnsHeading: string
  columns: [string, string][]
  collage: string
  video: { heading: string; text: string }
  gallery: string
  faqHeading: string
  faq: [string, string][]
  journal: string
  newsletter: { heading: string; text: string }
  contact: { heading: string; text: string }
  about: { heading: string; text: string }
  posts: { title: string; excerpt: string; body: string }[]
}

const NEW_COPY: Record<(typeof NEW_IDS)[number], PremiumCopy> = {
  hearth: {
    announce: ['New ceramics just landed', 'Handmade pieces for a calm home'],
    slides: [
      { heading: 'Slow living, beautifully made', text: 'Handmade pieces for a calm, lived-in home.', button: 'Shop the collection' },
      { heading: 'Set the table', text: 'Stoneware, linen and light for long dinners.', button: 'Shop dining' },
    ],
    badges: [['Handmade', 'by small studios'], ['Natural', 'materials'], ['Small', 'batches'], ['Made', 'to keep']],
    categories: 'Shop by category',
    best: 'Most loved',
    fresh: 'New in',
    spotlight: 'Piece of the season',
    story: { heading: 'Made by hand, made to last', text: 'We work with small studios who still make things the slow way. Every vase is thrown, every throw is knitted, and no two are quite the same.', button: 'Meet our makers' },
    feature: { heading: 'Rest easy', text: 'Stone-washed linen, soft light and natural textures for a bedroom that feels like a deep breath.', button: 'Shop bedroom' },
    columnsHeading: 'Why Hearth',
    columns: [['Natural materials', 'Clay, oak, wool and linen. Nothing synthetic for the sake of it.'], ['Small batches', 'Made in limited runs so every piece gets proper care.'], ['Built to keep', 'Simple shapes that suit any room.']],
    collage: 'Around the home',
    video: { heading: 'Inside the studio', text: 'Add a video of your workshop or products.' },
    gallery: 'At home with Hearth',
    faqHeading: 'Good to know',
    faq: [['How long does delivery take?', 'Delivery times depend on where you are. Message us your country and we will tell you.'], ['Can I return something?', 'Message us before you order and we will explain how returns work.'], ['Is every piece identical to the photo?', 'Handmade pieces vary slightly in glaze and shape. That is part of their charm.'], ['Do you offer gift wrapping?', 'Send us a message and we will tell you what we can do.']],
    journal: 'From the journal',
    newsletter: { heading: 'Letters from Hearth', text: 'New pieces, maker stories and the occasional recipe. Once a month.' },
    contact: { heading: 'Say hello', text: 'Questions about a piece, an order or a custom size? Send us a note.' },
    about: { heading: 'Our story', text: 'Hearth started with a single kiln and a love for things that get better with use. Today we bring together a small group of makers whose work we would happily live with ourselves.' },
    posts: [
      { title: 'How to style a shelf in five steps', excerpt: 'Height, texture and a little empty space.', body: 'Start with one tall piece, add a few books laid flat, bring in something living, and leave room to breathe.' },
      { title: 'Caring for handmade ceramics', excerpt: 'Simple habits that keep glazes looking new.', body: 'Wash gently, avoid sudden temperature changes, and let pieces dry fully before stacking.' },
      { title: 'Meet the potter behind our vases', excerpt: 'A morning at the wheel.', body: 'Every vase in our collection starts as a lump of clay on the same wheel, in the same small studio.' },
    ],
  },
  ember: {
    announce: ['Small-batch coffee, roasted with care', 'New single origins just landed'],
    slides: [
      { heading: 'Coffee worth waking up for', text: 'Small-batch, freshly roasted beans from farms we know by name.', button: 'Shop coffee' },
      { heading: 'Roasted this week', text: 'Every bag carries its roast date. Freshness you can taste.', button: 'See this week' },
    ],
    badges: [['Fresh', 'roasted weekly'], ['Direct', 'from farms'], ['Whole bean', 'or ground'], ['Small', 'batches']],
    categories: 'Shop the roastery',
    best: 'Bestselling coffees',
    fresh: 'Brewing gear',
    spotlight: 'Our signature roast',
    story: { heading: 'From farm to cup', text: 'We buy directly from growers, pay above market price, and roast in small batches so every bean shows its best.', button: 'Our sourcing' },
    feature: { heading: 'Brew it better', text: 'A good grinder and a simple dripper are all you need for café-level coffee at home.', button: 'Shop gear' },
    columnsHeading: 'Why Ember',
    columns: [['Roasted to order', 'Nothing sits on a shelf. We roast for the orders we have.'], ['Traceable', 'Know the farm, the altitude and the harvest.'], ['Brewing help', 'Guides for every way you make coffee.']],
    collage: 'Inside the roastery',
    video: { heading: 'Watch a roast', text: 'Add a video of your roaster at work.' },
    gallery: 'Morning rituals',
    faqHeading: 'Brew guide',
    faq: [['Whole bean or ground?', 'Whole bean keeps longest. Choose ground and tell us your brew method.'], ['How fresh is it?', 'Every bag carries its roast date.'], ['Which coffee should I choose?', 'Tell us how you brew and what you like, and we will suggest one.'], ['How should I store coffee?', 'In its bag, sealed, somewhere cool and dark. Not the fridge.']],
    journal: 'Stories from the roastery',
    newsletter: { heading: 'Get first pour', text: 'New single origins and limited lots before anyone else.' },
    contact: { heading: 'Talk coffee with us', text: 'Wholesale, cafés or a question about your brew. We read every message.' },
    about: { heading: 'About Ember', text: 'Ember began as a tiny roaster in a garage and one stubborn idea: coffee should be fresh, fair and fun to drink.' },
    posts: [
      { title: 'The perfect pour-over', excerpt: 'Ratios, grind and patience.', body: 'Use 15 g of coffee to 250 g of water, a medium-fine grind and water just off the boil.' },
      { title: 'Why roast date matters', excerpt: 'The two-week sweet spot.', body: 'Coffee is at its best a few days to a few weeks after roasting.' },
      { title: 'A visit to the farm', excerpt: 'Harvest season with our growers.', body: 'Picking only the ripest cherries takes time, and you can taste it in the cup.' },
    ],
  },
  kinetic: {
    announce: ['New drop just landed', 'Made for every rep, run and recovery'],
    slides: [
      { heading: 'Move without limits', text: 'Performance gear engineered for every rep, run and recovery.', button: 'Shop new drop' },
      { heading: 'Train harder. Recover faster.', text: 'Fabrics that breathe, stretch and keep up.', button: 'Shop training' },
    ],
    badges: [['4-way', 'stretch'], ['Sweat', 'wicking'], ['Light', 'fabrics'], ['Made', 'to move']],
    categories: 'Shop by sport',
    best: 'Bestsellers',
    fresh: 'Just dropped',
    spotlight: 'Gear of the week',
    story: { heading: 'Built in the lab, proven on the track', text: 'Designed with runners and lifters, from the first sketch to the final stitch.', button: 'Our tech' },
    feature: { heading: 'Take it outside', text: 'Trail-ready layers that handle wind, mud and early starts.', button: 'Shop outdoor' },
    columnsHeading: 'Engineered for performance',
    columns: [['Breathable', 'Mesh zones where you heat up most.'], ['Lightweight', 'Feels like nothing, moves like you.'], ['Durable', 'Strong seams for hard sessions.']],
    collage: 'In motion',
    video: { heading: 'See it in action', text: 'Add your campaign film or a training video.' },
    gallery: '#MoveWithKinetic',
    faqHeading: 'Need help?',
    faq: [['How do sizes fit?', 'True to size. Between sizes? Size up for a relaxed fit.'], ['Can I return something?', 'Message us before you order and we will explain how returns work.'], ['How long does delivery take?', 'Delivery times depend on where you are. Message us your country and we will tell you.'], ['How do I wash it?', 'Cold wash, no fabric softener, hang to dry.']],
    journal: 'Training notes',
    newsletter: { heading: 'Never miss a drop', text: 'New releases and training notes in your inbox.' },
    contact: { heading: 'Get in touch', text: 'Sizing, orders or team kit. We are here to help.' },
    about: { heading: 'About Kinetic', text: 'Kinetic was started by athletes tired of choosing between gear that looks good and gear that works. So we made both.' },
    posts: [
      { title: '5 warm-ups before every run', excerpt: 'Ten minutes that save your knees.', body: 'Leg swings, hip circles, lunges, high knees and strides.' },
      { title: 'How to pick running shoes', excerpt: 'Cushion, drop and fit explained.', body: 'Start with how far you run, then match cushioning and fit to your stride.' },
      { title: 'Recovery is training too', excerpt: 'Sleep, fuel and rest days.', body: 'Your body gets stronger between sessions, not during them.' },
    ],
  },
  aurum: {
    announce: ['New pieces from the atelier', 'Fine jewellery, made by hand'],
    slides: [
      { heading: 'Gold, made to be treasured', text: 'Fine jewellery crafted by hand, designed to be worn every day.', button: 'Discover the collection' },
      { heading: 'The art of the stack', text: 'Delicate rings made to be layered.', button: 'Shop rings' },
    ],
    badges: [['18k', 'solid gold'], ['Ethically', 'sourced'], ['Made', 'by hand'], ['Timeless', 'design']],
    categories: 'Shop by piece',
    best: 'Signature pieces',
    fresh: 'New arrivals',
    spotlight: 'The piece of the moment',
    story: { heading: 'Crafted at the bench', text: 'Each piece is shaped, set and polished by hand in our atelier. It takes time, and we would not have it any other way.', button: 'Visit the atelier' },
    feature: { heading: 'Made to be kept', text: 'Pieces for the moments you want to remember.', button: 'Shop gifts' },
    columnsHeading: 'Why Aurum',
    columns: [['Responsibly sourced', 'Recycled gold and conflict-free stones.'], ['Made by hand', 'Shaped and finished by skilled jewellers.'], ['Easy to care for', 'Simple advice to keep every piece bright.']],
    collage: 'The collection',
    video: { heading: 'Behind the craft', text: 'Add a film of your atelier.' },
    gallery: 'Worn by you',
    faqHeading: 'Client care',
    faq: [['Is your gold solid?', 'Our fine pieces are 18k solid gold. Vermeil pieces are clearly marked.'], ['Can I engrave a piece?', 'Ask us about engraving before you order.'], ['How do I find my ring size?', 'Send us a message and we will help you measure.'], ['Do you offer appointments?', 'Send us a message to ask about a visit or a call.']],
    journal: 'The Aurum journal',
    newsletter: { heading: 'Join the private list', text: 'New collections and private previews, a few times a year.' },
    contact: { heading: 'Book a consultation', text: 'Choose a piece together, in person or by video call.' },
    about: { heading: 'Our atelier', text: 'Aurum is a small family atelier. We design every piece ourselves and make it by hand, from the first sketch to the final polish.' },
    posts: [
      { title: 'How to layer necklaces', excerpt: 'Lengths, weights and spacing.', body: 'Pair a fine chain with a slightly longer pendant and leave a few centimetres between each.' },
      { title: 'Caring for fine jewellery', excerpt: 'Keep the shine for years.', body: 'Store pieces apart, take them off to swim, and clean gently with warm water.' },
      { title: 'The story of the signet ring', excerpt: 'From seals to self-expression.', body: 'Once used to seal letters, the signet ring is now a personal mark worn every day.' },
    ],
  },
  volt: {
    announce: ['New audio just landed', 'Tech that is simple to use'],
    slides: [
      { heading: 'Sound that moves you', text: 'Wireless audio with deep bass and all-day battery.', button: 'Shop audio' },
      { heading: 'Your desk, upgraded', text: 'Keyboards, chargers and gear that just works.', button: 'Shop desk setup' },
    ],
    badges: [['Wireless', 'audio'], ['Long', 'battery life'], ['Easy', 'setup'], ['Clean', 'design']],
    categories: 'Shop by category',
    best: 'Top picks',
    fresh: 'Just launched',
    spotlight: 'Featured device',
    story: { heading: 'Designed for everyday life', text: 'We make tech that disappears into your day: easy to set up, simple to use and built to last.', button: 'Our approach' },
    feature: { heading: 'Big sound, small size', text: 'A speaker that fills the room and fits in your bag.', button: 'Shop speakers' },
    columnsHeading: 'Why Volt',
    columns: [['Long battery life', 'Charge less, listen and work more.'], ['Seamless pairing', 'Connects in seconds across your devices.'], ['Built to last', 'Solid materials for daily use.']],
    collage: 'The Volt range',
    video: { heading: 'See how it works', text: 'Add a product video or unboxing.' },
    gallery: 'Setups we love',
    faqHeading: 'Support',
    faq: [['Is there a warranty?', 'Message us and we will tell you what applies to your device.'], ['Will it work with my phone?', 'Yes, all Volt devices work with iOS and Android.'], ['How long does delivery take?', 'Delivery times depend on where you are. Message us your country and we will tell you.'], ['Can I return it?', 'Message us before you order and we will explain how returns work.']],
    journal: 'Guides & news',
    newsletter: { heading: 'Get launch news first', text: 'New products and firmware updates.' },
    contact: { heading: 'Contact support', text: 'Questions about setup or an order? Send us a message.' },
    about: { heading: 'About Volt', text: 'Volt was founded by engineers who wanted great tech without the fuss. We design every product around how people actually use it.' },
    posts: [
      { title: 'Choosing the right earbuds', excerpt: 'Fit, sound and noise cancelling.', body: 'Start with fit: earbuds only sound great when they seal well.' },
      { title: 'Build a tidy desk setup', excerpt: 'Fewer cables, more focus.', body: 'One charger, a wireless keyboard and a cable tray change everything.' },
      { title: 'Make your battery last longer', excerpt: 'Small habits, big difference.', body: 'Avoid full drains, keep devices cool and update firmware.' },
    ],
  },
  verdant: {
    announce: ['New botanical formulas', 'Clean, vegan and cruelty free'],
    slides: [
      { heading: 'Skincare, rooted in nature', text: 'Gentle botanical formulas for calm, glowing skin.', button: 'Shop skincare' },
      { heading: 'Your glow, simplified', text: 'A three-step routine that fits any morning.', button: 'Build your routine' },
    ],
    badges: [['Vegan', 'formulas'], ['Cruelty', 'free'], ['Recyclable', 'packaging'], ['Gentle', 'on skin']],
    categories: 'Shop by step',
    best: 'Customer favourites',
    fresh: 'New formulas',
    spotlight: 'Hero product',
    story: { heading: 'Ingredients you can pronounce', text: 'We use plant-based actives in thoughtful amounts, and we list every ingredient on the front of the box.', button: 'Our ingredients' },
    feature: { heading: 'A ritual, not a chore', text: 'Cleanse, treat and moisturise. Three minutes, twice a day.', button: 'Shop the routine' },
    columnsHeading: 'Your 3-step routine',
    columns: [['1. Cleanse', 'A gentle gel that leaves skin soft, never tight.'], ['2. Treat', 'Serums with vitamin C and botanical oils.'], ['3. Moisturise', 'Light hydration that lasts all day.']],
    collage: 'The ritual',
    video: { heading: 'How to apply', text: 'Add a tutorial video for your routine.' },
    gallery: 'Your shelfies',
    faqHeading: 'Questions',
    faq: [['Is it suitable for sensitive skin?', 'Our formulas are gentle and fragrance free. Patch test first if you are unsure.'], ['Are your products vegan?', 'Yes, every product is vegan and cruelty free.'], ['How long does a bottle last?', 'Around two months with daily use.'], ['Is the packaging recyclable?', 'Glass and aluminium, all recyclable.']],
    journal: 'The skin journal',
    newsletter: { heading: 'Join the Verdant circle', text: 'Skin tips and new launches.' },
    contact: { heading: 'We are here to help', text: 'Not sure where to start? Tell us about your skin and we will suggest a routine.' },
    about: { heading: 'Our philosophy', text: 'Verdant started in a small kitchen with a simple belief: skincare should be kind to your skin and to the planet.' },
    posts: [
      { title: 'Morning vs evening routine', excerpt: 'What to use, and when.', body: 'Vitamin C in the morning, richer oils at night, sunscreen always.' },
      { title: 'Why we love rosehip oil', excerpt: 'A small bottle, big results.', body: 'Rich in fatty acids, rosehip oil leaves skin soft and dewy.' },
      { title: 'Patch testing, explained', excerpt: 'The 24-hour check.', body: 'Apply a little behind the ear and wait a day before using it on your face.' },
    ],
  },
}

const BASE_DEMO = { ...NEW_DEMO, ...BEAUTY_DEMO, ...MORE_DEMO }
const BASE_COPY = { ...NEW_COPY, ...BEAUTY_COPY, ...MORE_COPY }
const PALETTE_DEMO = paletteDemo(BASE_DEMO)
export const PREMIUM_DEMO: Record<PremiumId, PremiumDemo> = { ...PALETTE_DEMO, ...BASE_DEMO }
export const PREMIUM_COPY: Record<PremiumId, PremiumCopy> = { ...paletteCopy(BASE_COPY, BASE_DEMO), ...BASE_COPY }
