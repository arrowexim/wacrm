// What makes one premium theme's home page different from the next: the
// order of its sections (six layout families, varied inside each family)
// and its own words for the style guide and the "how it is made" steps.
import type { PremiumId } from './premium'

export type HomeKey =
  | 'hero' | 'badges' | 'cats' | 'best' | 'guide' | 'story' | 'steps' | 'spot' | 'columns' | 'banner' | 'collage'
  | 'about' | 'tabs' | 'trade' | 'feature' | 'video' | 'gallery' | 'faq' | 'journal' | 'news' | 'contact'

export type LayoutId = 'editorial' | 'product' | 'ritual' | 'playful' | 'energy' | 'trade'

export const LAYOUTS: Record<LayoutId, { name: string; themes: PremiumId[]; lead: HomeKey[]; mid: HomeKey[]; end: HomeKey[] }> = {
  // Brand first: a statement, a mosaic, then the products.
  editorial: {
    name: 'Editorial', themes: ['couture', 'atelier', 'velvet', 'aurum', 'harbor', 'prism', 'nocturne', 'lustre'],
    lead: ['hero', 'about', 'collage'],
    mid: ['best', 'story', 'guide', 'banner', 'tabs', 'steps', 'spot', 'feature', 'cats', 'columns', 'video'],
    end: ['gallery', 'journal', 'trade', 'badges', 'faq', 'news', 'contact'],
  },
  // One product first: spotlight and reasons to buy straight after the hero.
  product: {
    name: 'Product first', themes: ['soundwave', 'aubergine', 'volt', 'spark'],
    lead: ['hero', 'spot', 'badges', 'columns'],
    mid: ['feature', 'guide', 'banner', 'best', 'steps', 'collage', 'tabs', 'story', 'cats', 'about'],
    end: ['faq', 'video', 'gallery', 'trade', 'journal', 'news', 'contact'],
  },
  // How it is made and used, then what to pick.
  ritual: {
    name: 'Story & ritual', themes: ['hydra', 'verdant', 'tresses', 'bloom', 'hearth', 'velour', 'aurora', 'ember', 'citrus'],
    lead: ['hero', 'badges', 'guide'],
    mid: ['steps', 'best', 'story', 'cats', 'banner', 'spot', 'columns', 'tabs', 'feature', 'collage', 'about'],
    end: ['video', 'journal', 'faq', 'gallery', 'trade', 'news', 'contact'],
  },
  // Categories and tabs up front, photos all the way down.
  playful: {
    name: 'Playful', themes: ['marmalade', 'launch', 'gloss', 'pistachio', 'crunch', 'saffron', 'petal', 'maison'],
    lead: ['hero', 'cats', 'tabs'],
    mid: ['columns', 'guide', 'banner', 'spot', 'collage', 'steps', 'best', 'story', 'badges', 'feature'],
    end: ['gallery', 'video', 'news', 'about', 'journal', 'faq', 'trade', 'contact'],
  },
  // Drops and big photos, products every other section.
  energy: {
    name: 'High energy', themes: ['neon', 'kinetic', 'voyage'],
    lead: ['hero', 'tabs', 'banner'],
    mid: ['cats', 'spot', 'feature', 'best', 'columns', 'collage', 'steps', 'guide', 'story'],
    end: ['news', 'gallery', 'video', 'badges', 'about', 'faq', 'journal', 'trade', 'contact'],
  },
  // Catalogue and trade terms before anything else.
  trade: {
    name: 'Trade & catalogue', themes: ['grove', 'wholesale', 'summit', 'velocity'],
    lead: ['hero', 'badges', 'cats', 'trade'],
    mid: ['tabs', 'columns', 'best', 'steps', 'guide', 'spot', 'feature', 'banner', 'story', 'collage'],
    end: ['faq', 'contact', 'gallery', 'about', 'video', 'journal', 'news'],
  },
}

/** A theme's layout family and its place in it (used to vary the details). */
export function layoutOf(id: PremiumId): { id: LayoutId; name: string; index: number } {
  for (const [k, l] of Object.entries(LAYOUTS)) {
    const index = l.themes.indexOf(id)
    if (index >= 0) return { id: k as LayoutId, name: l.name, index }
  }
  return { id: 'editorial', name: LAYOUTS.editorial.name, index: 0 }
}

/** The order of a theme's home sections: its family's order, with the middle turned a little further for each theme. */
export function homeOrder(id: PremiumId): HomeKey[] {
  const l = layoutOf(id)
  const { lead, mid, end } = LAYOUTS[l.id]
  const turn = (l.index * 3) % mid.length
  return [...lead, ...mid.slice(turn), ...mid.slice(0, turn), ...end]
}

/** Style guide: [small line, heading]. */
export const GUIDE_COPY: Record<PremiumId, [string, string]> = {
  couture: ['The silhouettes', 'Choose your line'],
  soundwave: ['Find your sound', 'Which one fits your day?'],
  aurora: ['Material library', 'Start with one object'],
  velour: ['Room by room', 'Pieces to build around'],
  aubergine: ['Tonight, choose', 'What helps you switch off?'],
  neon: ['Pick your kit', 'Built for how you move'],
  hydra: ['Know your skin', 'What does your skin need today?'],
  summit: ['Pack list', 'Gear for the way you go'],
  nocturne: ['Scent families', 'Which night is yours?'],
  marmalade: ['Pet personalities', 'What is your little one like?'],
  grove: ['Fast finder', 'Stock up by type'],
  velvet: ['The wardrobe', 'Pieces with presence'],
  pistachio: ['Flavour finder', 'Nutty, fruity or both?'],
  harbor: ['Gift guide', 'A piece for every occasion'],
  petal: ['Say it with stems', 'Who are you sending to?'],
  voyage: ['Trip planner', 'How long are you away?'],
  crunch: ['Pick your crunch', 'What are you snacking on?'],
  citrus: ['Pour finder', 'How do you take yours?'],
  hearth: ['Made to live with', 'Find the piece your room is missing'],
  ember: ['Roast guide', 'Light, dark or somewhere between'],
  kinetic: ['Train smarter', 'Choose by session'],
  aurum: ['The jewellery box', 'Everyday gold, chosen well'],
  volt: ['Compare', 'The right tech for the task'],
  verdant: ['Skin guide', 'Build your routine'],
  tresses: ['Texture guide', 'Find your texture'],
  gloss: ['Nail moods', 'What is your finish?'],
  bloom: ['Treatment guide', 'What would feel good today?'],
  lustre: ['Fragrance wardrobe', 'Find your signature'],
  maison: ['Flower guide', 'Choose a bouquet by mood'],
  wholesale: ['Packing guide', 'What are you shipping?'],
  velocity: ['Tool finder', 'What are you working on?'],
  spark: ['Sleep guide', 'How do you sleep?'],
  atelier: ['The leather edit', 'One bag, many years'],
  launch: ['Pet guide', 'What does your pet need?'],
  saffron: ['Spice guide', 'What are you cooking?'],
  prism: ['The uniform', 'Start with the essentials'],
}

type Steps = { eyebrow: string; heading: string; steps: [string, string][] }
/** "How it is made", by kind of shop (a palette theme without its own uses its base's steps). */
export const STEPS_COPY: Record<string, Steps> = {
  couture: { eyebrow: 'In the studio', heading: 'From cloth to evening', steps: [['Drape', 'Satin pinned on the stand until the line is right.'], ['Cut', 'One pattern, cut slowly and by hand.'], ['Fit', 'Worn, walked in and adjusted.']] },
  summit: { eyebrow: 'Before you go', heading: 'Plan, pack, climb', steps: [['Plan', 'Check the route, the weather and the way back.'], ['Pack', 'Heavy things close to your back.'], ['Climb', 'Start early and turn around when you should.']] },
  velvet: { eyebrow: 'The craft', heading: 'From thread to celebration', steps: [['Woven', 'Silk and gold thread on the loom.'], ['Embroidered', 'Patterns drawn, then stitched by hand.'], ['Finished', 'Tassels, borders and a careful fold.']] },
  pistachio: { eyebrow: 'In the kitchen', heading: 'How a tray comes together', steps: [['Crush', 'Pistachios, chopped just before baking.'], ['Bake', 'Small trays, watched closely.'], ['Finish', 'Honey, berries and one more handful.']] },
  crunch: { eyebrow: 'Snack kitchen', heading: 'How we get the crunch', steps: [['Pick', 'Good nuts, whole grains, real spice.'], ['Roast', 'High heat, small pans, constant tossing.'], ['Pack', 'Sealed as soon as they are cool.']] },
  citrus: { eyebrow: 'From crate to glass', heading: 'How we make it', steps: [['Pick', 'Ripe, heavy fruit with bright skin.'], ['Press', 'Squeezed and tasted, batch by batch.'], ['Chill', 'Served cold, always over ice.']] },
  hearth: { eyebrow: 'In the workshop', heading: 'Made slowly, on purpose', steps: [['Drawn by hand', 'Every piece starts as a sketch and a sample.'], ['Shaped by makers', 'Clay, oak and wool worked in small batches.'], ['Finished and checked', 'Glazed, oiled or washed, then looked over once more.']] },
  ember: { eyebrow: 'From tree to cup', heading: 'How we roast', steps: [['Picked ripe', 'Beans chosen by taste, lot by lot.'], ['Roasted in small batches', 'Each origin gets its own roast.'], ['Rested and packed', 'Packed when the flavour has settled.']] },
  kinetic: { eyebrow: 'Test, sweat, repeat', heading: 'How a drop gets made', steps: [['Designed with athletes', 'We start with what gets in the way.'], ['Tested in training', 'Worn hard, washed often, then changed.'], ['Released in drops', 'Small runs, so each one is worth the wait.']] },
  aurum: { eyebrow: 'At the bench', heading: 'From sketch to setting', steps: [['Designed', 'A drawing, then a model in wax.'], ['Cast and set', 'Made at the bench by one goldsmith.'], ['Polished', 'Finished by hand and boxed.']] },
  volt: { eyebrow: 'Inside the lab', heading: 'Engineered, then simplified', steps: [['Prototype', 'We build it rough and use it daily.'], ['Tune', 'Sound, battery and fit, adjusted until they disappear.'], ['Ship', 'Set up in minutes, with help if you want it.']] },
  verdant: { eyebrow: 'Your routine', heading: 'Three steps, morning and night', steps: [['Cleanse', 'Start with a gentle wash.'], ['Treat', 'Add the serum your skin is asking for.'], ['Protect', 'Seal it in with a light moisturiser.']] },
  tresses: { eyebrow: 'Your new hair', heading: 'From choosing to wearing', steps: [['Match', 'Pick a texture and length, or send us a photo.'], ['Install', 'Clip in at home or visit your stylist.'], ['Care', 'Wash gently, air dry and wrap at night.']] },
  gloss: { eyebrow: 'At-home manicure', heading: 'Salon nails in three moves', steps: [['Prep', 'File, push back cuticles and wipe clean.'], ['Paint', 'Two thin coats beat one thick one.'], ['Shine', 'Top coat, cuticle oil, done.']] },
  bloom: { eyebrow: 'Your visit', heading: 'What to expect', steps: [['Talk', 'We ask what you like and what you do not.'], ['Relax', 'Your treatment, at your pace.'], ['Take it home', 'Simple advice to keep the feeling.']] },
  lustre: { eyebrow: 'The perfumer', heading: 'How a scent is composed', steps: [['Top', 'The first impression: bright and brief.'], ['Heart', 'What people remember about you.'], ['Base', 'What stays on your skin at the end of the night.']] },
  maison: { eyebrow: 'In the studio', heading: 'From stem to doorstep', steps: [['Chosen at market', 'Stems picked for the season.'], ['Arranged by hand', 'Each bouquet built by a florist.'], ['Wrapped with a note', 'Your words, written on a card.']] },
  wholesale: { eyebrow: 'Ordering', heading: 'How trade orders work', steps: [['Send your list', 'Tell us sizes and quantities.'], ['Get a quote', 'We reply with prices for your volume.'], ['Reorder in a tap', 'Your last order is saved for next time.']] },
  velocity: { eyebrow: 'Get it done', heading: 'From search to site', steps: [['Find it', 'Filter by type, size or price.'], ['Check it', 'Clear specs on every tool.'], ['Get to work', 'Packed ready to use.']] },
  spark: { eyebrow: 'Wind down', heading: 'A calmer night in three steps', steps: [['Dim', 'Lights low, phone away.'], ['Settle', 'Cool pillow, soft weight.'], ['Drift', 'Let the quiet do the rest.']] },
  atelier: { eyebrow: 'The craft', heading: 'Cut, stitched, burnished', steps: [['Cut', 'One hide, chosen for its grain.'], ['Stitched', 'Waxed thread, saddle stitch.'], ['Burnished', 'Edges finished until they glow.']] },
  launch: { eyebrow: 'Happy home', heading: 'Three steps to a happier pet', steps: [['Tell us about them', 'Size, age and favourite mischief.'], ['Pick their kit', 'Food, sleep, play, sorted.'], ['Watch them settle in', 'Zoomies not included.']] },
  saffron: { eyebrow: 'Farm to jar', heading: 'Where the flavour comes from', steps: [['Grown', 'By farmers we know by name.'], ['Ground', 'In small batches, close to packing.'], ['Cooked', 'In your kitchen, a pinch at a time.']] },
  prism: { eyebrow: 'Our method', heading: 'Fewer, better pieces', steps: [['Pattern', 'Cut and recut until it hangs right.'], ['Fabric', 'Natural fibres, chosen by touch.'], ['Fit', 'Worn by real people before it is made.']] },
}
