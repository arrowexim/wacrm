// ============================================================
// Website theme schema: every section and block the builder offers,
// with the settings each one has. The editor builds its settings panel
// from this, the cleaner validates saved JSON against it, and the
// storefront renders by type. Pure data, safe on client and server.
// ============================================================

export type GroupId = 'header' | 'template' | 'footer'
export const TEMPLATE_IDS = ['home', 'product', 'collection', 'about', 'contact', 'page', 'blog', 'article'] as const
export type TemplateId = (typeof TEMPLATE_IDS)[number]

export const TEMPLATE_LABELS: Record<TemplateId, string> = {
  home: 'Home page',
  product: 'Products › Default product',
  collection: 'Collections › Default collection',
  about: 'Pages › About us',
  contact: 'Pages › Contact',
  page: 'Pages › Default page',
  blog: 'Blogs › Blog',
  article: 'Blog posts › Default blog post',
}

export type Field =
  | { type: 'text'; id: string; label: string; default?: string; max?: number; placeholder?: string }
  | { type: 'textarea'; id: string; label: string; default?: string; max?: number }
  | { type: 'richtext'; id: string; label: string; default?: string }
  | { type: 'image'; id: string; label: string }
  | { type: 'link'; id: string; label: string; default?: string }
  | { type: 'select'; id: string; label: string; options: readonly string[]; default: string }
  | { type: 'range'; id: string; label: string; min: number; max: number; step?: number; unit?: string; default: number }
  | { type: 'toggle'; id: string; label: string; default: boolean }
  | { type: 'scheme'; id: string; label: string; default: number }
  | { type: 'collection'; id: string; label: string; default?: string }
  | { type: 'product'; id: string; label: string }
  | { type: 'video'; id: string; label: string }
  /** A group title in the settings panel; stores nothing. */
  | { type: 'heading'; id: string; label: string }
  /** CSS that applies to this section only. */
  | { type: 'css'; id: string; label: string }

export interface BlockDef {
  name: string
  fields: Field[]
  /** Most of this block per section. */
  limit?: number
}

export interface SectionDef {
  name: string
  group: GroupId
  /** Templates it can be added to; omitted = every template. */
  templates?: TemplateId[]
  /** One per group/template (header, footer, main product …). */
  single?: boolean
  /** Can't be removed (the page breaks without it). */
  required?: boolean
  fields: Field[]
  blocks?: Record<string, BlockDef>
  defaultBlocks?: { type: string; settings?: Record<string, unknown> }[]
  /** Shown in the add-section library. */
  description: string
}

const scheme = (d = 0): Field => ({ type: 'scheme', id: 'scheme', label: 'Color scheme', default: d })
const padding = (top = 36, bottom = 36): Field[] => [
  { type: 'range', id: 'pad_top', label: 'Top padding', min: 0, max: 120, step: 4, unit: 'px', default: top },
  { type: 'range', id: 'pad_bottom', label: 'Bottom padding', min: 0, max: 120, step: 4, unit: 'px', default: bottom },
]
const group = (label: string): Field => ({ type: 'heading', id: `_g_${label.toLowerCase().replace(/[^a-z]+/g, '_')}`, label })
const utilities = (on: boolean): Field[] => [
  { type: 'toggle', id: 'country_selector', label: 'Country / currency selector', default: on },
  { type: 'toggle', id: 'language_selector', label: 'Language selector', default: on },
]
export const CUSTOM_CSS: Field = { type: 'css', id: 'custom_css', label: 'Custom CSS' }
/** Advanced settings every section gets: visibility, schedule, animation, layout and background. */
export const ADVANCED: Field[] = [
  group('Advanced'),
  { type: 'toggle', id: 'adv_desktop', label: 'Show on desktop', default: true },
  { type: 'toggle', id: 'adv_mobile', label: 'Show on mobile', default: true },
  { type: 'text', id: 'adv_show_from', label: 'Show from date (YYYY-MM-DD)', default: '', max: 10, placeholder: '2026-12-20' },
  { type: 'text', id: 'adv_show_until', label: 'Hide after date (YYYY-MM-DD)', default: '', max: 10, placeholder: '2026-12-31' },
  { type: 'select', id: 'adv_animation', label: 'Animation on scroll', options: ['None', 'Fade in', 'Fade up', 'Zoom in', 'Slide in'], default: 'None' },
  { type: 'select', id: 'adv_width', label: 'Content width', options: ['Default', 'Narrow', 'Wide', 'Full width'], default: 'Default' },
  { type: 'range', id: 'adv_margin_top', label: 'Top margin', min: 0, max: 120, step: 4, unit: 'px', default: 0 },
  { type: 'range', id: 'adv_margin_bottom', label: 'Bottom margin', min: 0, max: 120, step: 4, unit: 'px', default: 0 },
  { type: 'range', id: 'adv_radius', label: 'Section corner radius', min: 0, max: 48, step: 2, unit: 'px', default: 0 },
  { type: 'select', id: 'adv_border', label: 'Border line', options: ['None', 'Top', 'Bottom', 'Top and bottom'], default: 'None' },
  { type: 'image', id: 'adv_bg_image', label: 'Background image' },
  { type: 'range', id: 'adv_overlay', label: 'Background overlay', min: 0, max: 90, step: 5, unit: '%', default: 40 },
  { type: 'text', id: 'adv_anchor', label: 'Anchor ID (link to it with #id)', default: '', max: 40, placeholder: 'offers' },
]
const align: Field = { type: 'select', id: 'align', label: 'Alignment', options: ['Left', 'Center', 'Right'], default: 'Center' }

const HEADING: BlockDef = {
  name: 'Heading',
  fields: [
    { type: 'text', id: 'text', label: 'Heading', default: 'Your heading', max: 160 },
    { type: 'select', id: 'size', label: 'Size', options: ['Small', 'Medium', 'Large'], default: 'Medium' },
  ],
  limit: 2,
}
const TEXT: BlockDef = { name: 'Text', fields: [{ type: 'richtext', id: 'text', label: 'Text', default: 'Share a few words about this.' }], limit: 3 }
const BUTTON: BlockDef = {
  name: 'Button',
  fields: [
    { type: 'text', id: 'label', label: 'Label', default: 'Shop all', max: 40 },
    { type: 'link', id: 'link', label: 'Link', default: '/collections/all' },
    { type: 'select', id: 'style', label: 'Style', options: ['Solid', 'Outline'], default: 'Solid' },
  ],
  limit: 2,
}
const WHATSAPP_BUTTON: BlockDef = {
  name: 'WhatsApp button',
  fields: [{ type: 'text', id: 'label', label: 'Label', default: 'Chat on WhatsApp', max: 40 }],
  limit: 1,
}

/** Payment names a new store's footer starts with. */
export const FOOTER_PAYMENTS = 'Visa, Mastercard, PayPal, Apple Pay'

export const SECTIONS: Record<string, SectionDef> = {
  announcement_bar: {
    name: 'Announcement bar',
    group: 'header',
    single: true,
    description: 'A thin bar of news at the very top',
    fields: [
      { type: 'toggle', id: 'autoplay', label: 'Auto rotate announcements', default: false },
      { type: 'range', id: 'speed', label: 'Change every', min: 3, max: 10, step: 1, unit: 's', default: 5 },
      group('Color'),
      scheme(3),
      { type: 'toggle', id: 'separator', label: 'Separator line', default: false },
      group('Utilities'),
      { type: 'toggle', id: 'large_only', label: 'Show only on large screens', default: false },
      { type: 'toggle', id: 'social', label: 'Social media icons', default: false },
      ...utilities(false),
    ],
    blocks: {
      announcement: {
        name: 'Announcement',
        fields: [
          { type: 'text', id: 'text', label: 'Text', default: 'Welcome to our store', max: 160 },
          { type: 'link', id: 'link', label: 'Link' },
        ],
        limit: 3,
      },
    },
    defaultBlocks: [{ type: 'announcement' }],
  },
  header: {
    name: 'Header',
    group: 'header',
    single: true,
    required: true,
    description: 'Logo and menu',
    fields: [
      { type: 'image', id: 'logo', label: 'Logo image' },
      { type: 'text', id: 'logo_text', label: 'Logo text (when no image)', default: '', max: 60 },
      { type: 'text', id: 'tagline', label: 'Line under the logo', default: '', max: 60 },
      { type: 'range', id: 'logo_height', label: 'Logo height', min: 24, max: 120, step: 4, unit: 'px', default: 56 },
      group('Layout'),
      { type: 'select', id: 'logo_position', label: 'Logo position', options: ['Left', 'Middle left', 'Center', 'Top left', 'Top center'], default: 'Left' },
      { type: 'select', id: 'mobile_logo', label: 'Mobile logo position', options: ['Left', 'Center'], default: 'Left' },
      { type: 'select', id: 'menu', label: 'Menu', options: ['Main menu', 'Links in this section'], default: 'Main menu' },
      { type: 'select', id: 'menu_type', label: 'Menu type', options: ['Inline', 'Drawer'], default: 'Inline' },
      { type: 'toggle', id: 'sticky', label: 'Sticky header', default: true },
      { type: 'select', id: 'sticky_mode', label: 'Sticky behaviour', options: ['Always', 'On scroll up'], default: 'Always' },
      { type: 'toggle', id: 'separator', label: 'Separator line', default: false },
      { type: 'toggle', id: 'search', label: 'Show search', default: true },
      group('Color'),
      scheme(0),
      { type: 'scheme', id: 'menu_scheme', label: 'Menu color scheme (top layouts)', default: 0 },
      group('Utilities'),
      ...utilities(true),
      group('Spacing'),
      { type: 'range', id: 'pad_top', label: 'Top padding', min: 0, max: 40, step: 2, unit: 'px', default: 16 },
      { type: 'range', id: 'pad_bottom', label: 'Bottom padding', min: 0, max: 40, step: 2, unit: 'px', default: 16 },
    ],
    blocks: {
      link: {
        name: 'Menu link',
        fields: [
          { type: 'text', id: 'label', label: 'Label', default: 'Shop all', max: 40 },
          { type: 'link', id: 'link', label: 'Link', default: '/collections/all' },
        ],
        limit: 8,
      },
    },
    defaultBlocks: [
      { type: 'link', settings: { label: 'Home', link: '/' } },
      { type: 'link', settings: { label: 'Shop all', link: '/collections/all' } },
      { type: 'link', settings: { label: 'About us', link: '/pages/about' } },
      { type: 'link', settings: { label: 'Contact', link: '/pages/contact' } },
    ],
  },
  image_banner: {
    name: 'Image banner',
    group: 'template',
    description: 'Big photo with a headline and buttons',
    fields: [
      { type: 'image', id: 'image', label: 'Image' },
      { type: 'range', id: 'overlay', label: 'Overlay opacity', min: 0, max: 90, step: 5, unit: '%', default: 30 },
      { type: 'select', id: 'height', label: 'Height', options: ['Small', 'Medium', 'Large'], default: 'Medium' },
      { type: 'select', id: 'position', label: 'Content position', options: ['Top', 'Middle', 'Bottom'], default: 'Middle' },
      align,
      scheme(1),
      ...padding(0, 0),
    ],
    blocks: { heading: HEADING, text: TEXT, button: BUTTON, whatsapp: WHATSAPP_BUTTON },
    defaultBlocks: [
      { type: 'heading', settings: { text: 'Made for you', size: 'Large' } },
      { type: 'text', settings: { text: 'Discover our best sellers and new arrivals.' } },
      { type: 'button', settings: { label: 'Shop all', link: '/collections/all' } },
      { type: 'whatsapp' },
    ],
  },
  trust_badges: {
    name: 'Trust badges',
    group: 'template',
    description: 'Short facts in a row, like years and countries',
    fields: [{ type: 'range', id: 'columns', label: 'Columns on desktop', min: 2, max: 6, default: 4 }, scheme(0), ...padding(24, 24)],
    blocks: {
      badge: {
        name: 'Badge',
        fields: [
          { type: 'text', id: 'value', label: 'Big text', default: '', max: 20 },
          { type: 'text', id: 'label', label: 'Small text', default: '', max: 60 },
        ],
        limit: 6,
      },
    },
    defaultBlocks: [
      { type: 'badge', settings: { value: 'Easy', label: 'ordering' } },
      { type: 'badge', settings: { value: 'Friendly', label: 'support' } },
    ],
  },
  price_list: {
    name: 'Price list & quote basket',
    group: 'template',
    single: true,
    description: 'Prices by size; buyers build an order and send it on WhatsApp',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Bundle prices', max: 120 },
      { type: 'richtext', id: 'note', label: 'Note under the heading', default: 'US dollars per 100 g bundle. Shipping is added to your invoice.' },
      { type: 'select', id: 'layout', label: 'Layout', options: ['Cards', 'Table'], default: 'Cards' },
      { type: 'toggle', id: 'sample_kit', label: 'Show the sample kit', default: true },
      scheme(0),
      ...padding(),
    ],
  },
  featured_collection: {
    name: 'Featured collection',
    group: 'template',
    description: 'A grid of products from your Products',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Featured products', max: 120 },
      { type: 'collection', id: 'collection', label: 'Collection', default: 'all' },
      { type: 'range', id: 'count', label: 'Product count', min: 2, max: 16, default: 4 },
      { type: 'range', id: 'columns', label: 'Columns on desktop', min: 2, max: 5, default: 4 },
      { type: 'toggle', id: 'view_all', label: '"View all" button', default: true },
      scheme(0),
      ...padding(),
    ],
  },
  image_with_text: {
    name: 'Image with text',
    group: 'template',
    description: 'A photo beside a heading, text and button',
    fields: [
      { type: 'image', id: 'image', label: 'Image' },
      { type: 'select', id: 'image_height', label: 'Image height', options: ['Adapt to image', 'Small', 'Medium', 'Large'], default: 'Adapt to image' },
      { type: 'select', id: 'image_width', label: 'Image width', options: ['Small', 'Medium', 'Large'], default: 'Medium' },
      { type: 'select', id: 'image_shape', label: 'Image shape', options: ['Square corners', 'Rounded', 'Arch', 'Circle'], default: 'Square corners' },
      { type: 'select', id: 'placement', label: 'Image placement', options: ['Image first', 'Image second'], default: 'Image first' },
      group('Content'),
      { type: 'select', id: 'layout', label: 'Layout', options: ['Card', 'Seamless', 'Overlap'], default: 'Card' },
      { type: 'select', id: 'content_position', label: 'Content position', options: ['Top', 'Middle', 'Bottom'], default: 'Middle' },
      align,
      { type: 'select', id: 'width', label: 'Section width', options: ['Page', 'Full width'], default: 'Page' },
      group('Mobile'),
      { type: 'select', id: 'mobile_image', label: 'Image on mobile', options: ['Image first', 'Image second'], default: 'Image first' },
      group('Color'),
      scheme(0),
      group('Padding'),
      ...padding(),
    ],
    blocks: { heading: HEADING, text: TEXT, button: BUTTON },
    defaultBlocks: [
      { type: 'heading', settings: { text: 'Our story', size: 'Medium' } },
      { type: 'text', settings: { text: 'We choose every product with care, and we are happy to answer your questions.' } },
      { type: 'button', settings: { label: 'About us', link: '/pages/about' } },
    ],
  },
  rich_text: {
    name: 'Rich text',
    group: 'template',
    description: 'Heading, words and a button, no photo',
    fields: [align, scheme(0), ...padding()],
    blocks: { heading: HEADING, text: TEXT, button: BUTTON },
    defaultBlocks: [{ type: 'heading', settings: { text: 'Talk about your brand', size: 'Medium' } }, { type: 'text' }],
  },
  testimonials: {
    name: 'Testimonials',
    group: 'template',
    description: 'Reviews from your buyers',
    fields: [{ type: 'text', id: 'heading', label: 'Heading', default: 'What buyers say', max: 120 }, scheme(0), ...padding()],
    blocks: {
      review: {
        name: 'Review',
        fields: [
          { type: 'textarea', id: 'quote', label: 'Review', default: '', max: 600 },
          { type: 'text', id: 'author', label: 'Name and country', default: '', max: 80 },
          { type: 'range', id: 'stars', label: 'Stars', min: 1, max: 5, default: 5 },
        ],
        limit: 12,
      },
    },
    defaultBlocks: [{ type: 'review' }, { type: 'review' }],
  },
  faq: {
    name: 'FAQ',
    group: 'template',
    description: 'Questions that open to show the answer',
    fields: [{ type: 'text', id: 'heading', label: 'Heading', default: 'Questions', max: 120 }, scheme(0), ...padding()],
    blocks: {
      question: {
        name: 'Question',
        fields: [
          { type: 'text', id: 'q', label: 'Question', default: 'How long does shipping take?', max: 200 },
          { type: 'richtext', id: 'a', label: 'Answer', default: '' },
        ],
        limit: 20,
      },
    },
    defaultBlocks: [{ type: 'question' }],
  },
  photo_gallery: {
    name: 'Photo gallery',
    group: 'template',
    description: 'Your product photos in a grid',
    fields: [{ type: 'text', id: 'heading', label: 'Heading', default: 'Photos', max: 120 }, { type: 'range', id: 'columns', label: 'Columns on desktop', min: 2, max: 6, default: 4 }, scheme(0), ...padding()],
  },
  main_product: {
    name: 'Product information',
    group: 'template',
    templates: ['product'],
    single: true,
    required: true,
    description: 'Photo, price, options and order buttons',
    fields: [
      { type: 'select', id: 'media', label: 'Photo position', options: ['Left', 'Right'], default: 'Left' },
      { type: 'toggle', id: 'whatsapp', label: 'Order on WhatsApp button', default: true },
      scheme(0),
      ...padding(),
    ],
    blocks: {
      title: { name: 'Title', fields: [], limit: 1 },
      price: { name: 'Price', fields: [], limit: 1 },
      variant_picker: { name: 'Option picker', fields: [], limit: 1 },
      buy_buttons: { name: 'Buy buttons', fields: [], limit: 1 },
      description: { name: 'Description', fields: [], limit: 1 },
      text: TEXT,
    },
    defaultBlocks: [{ type: 'title' }, { type: 'price' }, { type: 'variant_picker' }, { type: 'buy_buttons' }, { type: 'description' }],
  },
  main_collection: {
    name: 'Product grid',
    group: 'template',
    templates: ['collection'],
    single: true,
    required: true,
    description: 'Every product in the collection, with filters (length, texture, colour, size, price) and sort',
    fields: [
      { type: 'range', id: 'columns', label: 'Columns on desktop', min: 2, max: 5, default: 4 },
      { type: 'toggle', id: 'filters', label: 'Category buttons', default: true },
      { type: 'toggle', id: 'facets', label: 'Filters and sort', default: true },
      { type: 'select', id: 'facet_layout', label: 'Filter style', options: ['Bar', 'Sidebar'], default: 'Bar' },
      scheme(0),
      ...padding(),
    ],
  },
  slideshow: {
    name: 'Slideshow',
    group: 'template',
    description: 'Several banners that slide one after another',
    fields: [
      { type: 'toggle', id: 'autoplay', label: 'Change slides automatically', default: true },
      { type: 'range', id: 'speed', label: 'Seconds per slide', min: 3, max: 10, default: 5, unit: 's' },
      { type: 'select', id: 'height', label: 'Height', options: ['Small', 'Medium', 'Large'], default: 'Medium' },
      { type: 'range', id: 'overlay', label: 'Overlay opacity', min: 0, max: 90, step: 5, unit: '%', default: 30 },
      align,
      ...padding(0, 0),
    ],
    blocks: {
      slide: {
        name: 'Slide',
        fields: [
          { type: 'image', id: 'image', label: 'Image' },
          { type: 'text', id: 'heading', label: 'Heading', default: 'Your slide heading', max: 160 },
          { type: 'richtext', id: 'text', label: 'Text', default: '' },
          { type: 'text', id: 'button_label', label: 'Button label', default: 'Shop now', max: 40 },
          { type: 'link', id: 'button_link', label: 'Button link', default: '/collections/all' },
        ],
        limit: 8,
      },
    },
    defaultBlocks: [
      { type: 'slide', settings: { heading: 'Welcome to our store' } },
      { type: 'slide', settings: { heading: 'New arrivals are here', button_label: 'Shop now', button_link: '/collections/all' } },
    ],
  },
  split_hero: {
    name: 'Split hero',
    group: 'template',
    description: 'Big headline on one side, product photo on the other, with numbered slides',
    fields: [
      { type: 'toggle', id: 'autoplay', label: 'Change slides automatically', default: true },
      { type: 'range', id: 'speed', label: 'Seconds per slide', min: 3, max: 10, default: 6, unit: 's' },
      { type: 'select', id: 'side', label: 'Photo side', options: ['Right', 'Left'], default: 'Right' },
      { type: 'select', id: 'frame', label: 'Photo frame', options: ['Glow', 'Arch', 'Rounded', 'Plain'], default: 'Glow' },
      { type: 'select', id: 'height', label: 'Height', options: ['Medium', 'Large'], default: 'Large' },
      scheme(1),
      ...padding(48, 48),
    ],
    blocks: {
      slide: {
        name: 'Slide',
        fields: [
          { type: 'image', id: 'image', label: 'Image' },
          { type: 'text', id: 'eyebrow', label: 'Small text above', default: 'New collection', max: 60 },
          { type: 'text', id: 'heading', label: 'Heading', default: 'Your big idea', max: 80 },
          { type: 'text', id: 'accent', label: 'Accent words (second line, in the button colour)', default: '', max: 60 },
          { type: 'richtext', id: 'text', label: 'Text', default: '' },
          { type: 'text', id: 'button_label', label: 'Button label', default: 'Shop now', max: 40 },
          { type: 'link', id: 'button_link', label: 'Button link', default: '/collections/all' },
        ],
        limit: 6,
      },
    },
    defaultBlocks: [
      { type: 'slide', settings: { eyebrow: 'New collection', heading: 'Made to be', accent: 'noticed', text: 'Tell buyers in one line why they will love it.' } },
    ],
  },
  multicolumn: {
    name: 'Multicolumn',
    group: 'template',
    description: 'Columns of photo, title and text, like features or steps',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Why buyers choose us', max: 120 },
      { type: 'range', id: 'columns', label: 'Columns on desktop', min: 2, max: 4, default: 3 },
      { type: 'select', id: 'image_ratio', label: 'Photo shape', options: ['Square', 'Wide', 'Round'], default: 'Wide' },
      align,
      scheme(0),
      ...padding(),
    ],
    blocks: {
      column: {
        name: 'Column',
        fields: [
          { type: 'image', id: 'image', label: 'Image' },
          { type: 'text', id: 'title', label: 'Title', default: 'Column title', max: 120 },
          { type: 'richtext', id: 'text', label: 'Text', default: '' },
          { type: 'text', id: 'link_label', label: 'Link label', default: '', max: 40 },
          { type: 'link', id: 'link', label: 'Link' },
        ],
        limit: 12,
      },
    },
    defaultBlocks: [
      { type: 'column', settings: { title: 'Easy to order' } },
      { type: 'column', settings: { title: 'Packed with care' } },
      { type: 'column', settings: { title: 'Here to help' } },
    ],
  },
  style_guide: {
    name: 'Style guide',
    group: 'template',
    description: 'Help buyers choose: textures, finishes or styles side by side, each linking to its products',
    fields: [
      { type: 'text', id: 'eyebrow', label: 'Small line above', default: 'Find your match', max: 60 },
      { type: 'text', id: 'heading', label: 'Heading', default: 'Shop by texture', max: 120 },
      { type: 'richtext', id: 'text', label: 'Text', default: '' },
      { type: 'select', id: 'layout', label: 'Style', options: ['Cards', 'Circles', 'Strip'], default: 'Cards' },
      scheme(0),
      ...padding(),
    ],
    blocks: {
      style: {
        name: 'Style',
        fields: [
          { type: 'image', id: 'image', label: 'Image' },
          { type: 'text', id: 'title', label: 'Name', default: 'Straight', max: 60 },
          { type: 'text', id: 'text', label: 'Short description', default: '', max: 160 },
          { type: 'text', id: 'tag', label: 'Tag (e.g. Bestseller)', default: '', max: 24 },
          { type: 'link', id: 'link', label: 'Link', default: '/collections/all' },
        ],
        limit: 8,
      },
    },
    defaultBlocks: [
      { type: 'style', settings: { title: 'Straight', text: 'Sleek and smooth from root to tip.' } },
      { type: 'style', settings: { title: 'Wavy', text: 'Soft, loose waves with natural movement.' } },
      { type: 'style', settings: { title: 'Curly', text: 'Defined curls that hold their shape.' } },
    ],
  },
  process_steps: {
    name: 'How it is made',
    group: 'template',
    description: 'Numbered steps: how you make, check and ship your products',
    fields: [
      { type: 'text', id: 'eyebrow', label: 'Small line above', default: 'Our process', max: 60 },
      { type: 'text', id: 'heading', label: 'Heading', default: 'From source to your door', max: 120 },
      { type: 'richtext', id: 'text', label: 'Text', default: '' },
      { type: 'select', id: 'layout', label: 'Style', options: ['Timeline', 'Cards', 'Big numbers'], default: 'Timeline' },
      { type: 'image', id: 'image', label: 'Photo beside the steps (optional)' },
      scheme(0),
      ...padding(),
    ],
    blocks: {
      step: {
        name: 'Step',
        fields: [
          { type: 'text', id: 'title', label: 'Title', default: 'Step', max: 80 },
          { type: 'richtext', id: 'text', label: 'Text', default: '' },
        ],
        limit: 6,
      },
    },
    defaultBlocks: [
      { type: 'step', settings: { title: 'Sourced with care', text: 'We choose every material ourselves.' } },
      { type: 'step', settings: { title: 'Made by hand', text: 'Each piece is made and checked in our own workshop.' } },
      { type: 'step', settings: { title: 'Packed and shipped', text: 'Packed carefully and sent with tracking.' } },
    ],
  },
  wholesale_invite: {
    name: 'Wholesale invite',
    group: 'template',
    description: 'Invite shops, brands and resellers to buy in bulk; links to your wholesale page or WhatsApp',
    fields: [
      { type: 'text', id: 'eyebrow', label: 'Small line above', default: 'For shops, brands and resellers', max: 60 },
      { type: 'text', id: 'heading', label: 'Heading', default: 'Buy wholesale', max: 120 },
      { type: 'richtext', id: 'text', label: 'Text', default: 'Trade prices, samples before you order, and private-label packing.' },
      { type: 'textarea', id: 'perks', label: 'Points (one per line)', default: 'Trade prices once approved\nSamples before bulk orders\nPrivate label on request', max: 600 },
      { type: 'text', id: 'button', label: 'Button label', default: 'Apply for wholesale', max: 40 },
      { type: 'select', id: 'layout', label: 'Style', options: ['Band', 'Split', 'Card'], default: 'Band' },
      { type: 'image', id: 'image', label: 'Photo (Split style)' },
      scheme(2),
      ...padding(56, 56),
    ],
  },
  collection_tabs: {
    name: 'Products in tabs',
    group: 'template',
    description: 'Products from a few collections, with tabs to switch between them',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Bestsellers', max: 120 },
      { type: 'range', id: 'count', label: 'Products per tab', min: 2, max: 12, default: 4 },
      { type: 'range', id: 'columns', label: 'Columns on desktop', min: 2, max: 5, default: 4 },
      scheme(0),
      ...padding(),
    ],
    blocks: {
      tab: { name: 'Tab', fields: [{ type: 'collection', id: 'collection', label: 'Collection', default: 'all' }, { type: 'text', id: 'label', label: 'Tab name (optional)', default: '', max: 40 }], limit: 6 },
    },
    defaultBlocks: [],
  },
  collage: {
    name: 'Collage',
    group: 'template',
    description: 'Two or three photos and products in a mosaic',
    fields: [{ type: 'text', id: 'heading', label: 'Heading', default: '', max: 120 }, { type: 'select', id: 'layout', label: 'Big tile', options: ['Left', 'Right'], default: 'Left' }, scheme(0), ...padding()],
    blocks: {
      image: { name: 'Image', fields: [{ type: 'image', id: 'image', label: 'Image' }, { type: 'text', id: 'caption', label: 'Caption', default: '', max: 80 }, { type: 'link', id: 'link', label: 'Link' }] },
      product: { name: 'Product', fields: [{ type: 'product', id: 'product', label: 'Product' }] },
      collection: { name: 'Collection', fields: [{ type: 'collection', id: 'collection', label: 'Collection', default: 'all' }, { type: 'image', id: 'image', label: 'Image (optional)' }] },
    },
    defaultBlocks: [{ type: 'collection' }, { type: 'image' }, { type: 'image' }],
  },
  video: {
    name: 'Video',
    group: 'template',
    description: 'A YouTube, Vimeo or MP4 video',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Inside our factory', max: 120 },
      { type: 'video', id: 'url', label: 'Video link (YouTube, Vimeo or .mp4)' },
      { type: 'image', id: 'cover', label: 'Cover image (optional)' },
      { type: 'text', id: 'description', label: 'Description for screen readers', default: '', max: 200 },
      { type: 'toggle', id: 'full_width', label: 'Full width', default: false },
      scheme(0),
      ...padding(),
    ],
  },
  collection_list: {
    name: 'Collection list',
    group: 'template',
    description: 'Your product categories as clickable tiles',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Shop by category', max: 120 },
      { type: 'range', id: 'columns', label: 'Columns on desktop', min: 2, max: 6, default: 4 },
      { type: 'range', id: 'count', label: 'Most to show (when no blocks)', min: 2, max: 12, default: 8 },
      scheme(0),
      ...padding(),
    ],
    blocks: {
      collection: { name: 'Collection', fields: [{ type: 'collection', id: 'collection', label: 'Collection', default: 'all' }, { type: 'image', id: 'image', label: 'Image (optional)' }], limit: 12 },
    },
    defaultBlocks: [],
  },
  featured_product: {
    name: 'Featured product',
    group: 'template',
    description: 'One product with photo, options and order buttons',
    fields: [
      { type: 'product', id: 'product', label: 'Product' },
      { type: 'select', id: 'media', label: 'Photo position', options: ['Left', 'Right'], default: 'Left' },
      { type: 'toggle', id: 'whatsapp', label: 'Order on WhatsApp button', default: true },
      scheme(0),
      ...padding(),
    ],
    blocks: {
      title: { name: 'Title', fields: [], limit: 1 },
      price: { name: 'Price', fields: [], limit: 1 },
      variant_picker: { name: 'Option picker', fields: [], limit: 1 },
      buy_buttons: { name: 'Buy buttons', fields: [], limit: 1 },
      description: { name: 'Description', fields: [], limit: 1 },
      text: TEXT,
    },
    defaultBlocks: [{ type: 'title' }, { type: 'price' }, { type: 'variant_picker' }, { type: 'buy_buttons' }],
  },
  contact_form: {
    name: 'Contact form',
    group: 'template',
    description: 'A form buyers fill in; each one becomes a lead',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Send us a message', max: 120 },
      { type: 'richtext', id: 'text', label: 'Text above the form', default: 'Tell us what you need. We reply within a day.' },
      { type: 'toggle', id: 'ask_phone', label: 'Ask for WhatsApp number', default: true },
      { type: 'toggle', id: 'ask_company', label: 'Ask for company', default: false },
      { type: 'toggle', id: 'ask_country', label: 'Ask for country', default: true },
      { type: 'text', id: 'button', label: 'Button label', default: 'Send', max: 40 },
      { type: 'text', id: 'thanks', label: 'Message after sending', default: 'Thank you! We will reply soon.', max: 200 },
      scheme(0),
      ...padding(),
    ],
  },
  newsletter: {
    name: 'Email signup',
    group: 'template',
    description: 'Collect emails for offers and news; each signup becomes a lead',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Get new stock and offers first', max: 120 },
      { type: 'richtext', id: 'text', label: 'Text', default: '' },
      { type: 'text', id: 'button', label: 'Button label', default: 'Subscribe', max: 40 },
      { type: 'text', id: 'thanks', label: 'Message after signing up', default: 'Thanks for subscribing!', max: 200 },
      { type: 'toggle', id: 'whatsapp', label: 'WhatsApp button beside the form', default: false },
      align,
      scheme(1),
      ...padding(),
    ],
  },
  blog_posts: {
    name: 'Blog posts',
    group: 'template',
    description: 'Your latest blog posts',
    fields: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'From the blog', max: 120 },
      { type: 'range', id: 'count', label: 'Posts to show', min: 1, max: 9, default: 3 },
      { type: 'toggle', id: 'show_date', label: 'Show date', default: true },
      scheme(0),
      ...padding(),
    ],
  },
  main_page: {
    name: 'Page content',
    group: 'template',
    templates: ['page'],
    single: true,
    required: true,
    description: 'The title and words of the page, from Online store › Pages',
    fields: [{ type: 'select', id: 'width', label: 'Text width', options: ['Narrow', 'Wide'], default: 'Narrow' }, scheme(0), ...padding()],
  },
  main_blog: {
    name: 'Blog posts list',
    group: 'template',
    templates: ['blog'],
    single: true,
    required: true,
    description: 'Every published blog post',
    fields: [{ type: 'range', id: 'columns', label: 'Columns on desktop', min: 1, max: 3, default: 3 }, { type: 'toggle', id: 'show_date', label: 'Show date', default: true }, scheme(0), ...padding()],
  },
  main_article: {
    name: 'Blog post',
    group: 'template',
    templates: ['article'],
    single: true,
    required: true,
    description: 'The blog post: photo, title, date and words',
    fields: [{ type: 'toggle', id: 'show_image', label: 'Show the post photo', default: true }, { type: 'toggle', id: 'show_author', label: 'Show author', default: true }, scheme(0), ...padding()],
  },
  footer: {
    name: 'Footer',
    group: 'footer',
    single: true,
    required: true,
    description: 'Links, contact details and copyright',
    fields: [
      { type: 'select', id: 'style', label: 'Footer style', options: ['Premium', 'Simple'], default: 'Premium' },
      { type: 'toggle', id: 'newsletter', label: 'Show newsletter sign-up', default: true },
      { type: 'text', id: 'newsletter_heading', label: 'Newsletter heading', default: 'Join our newsletter', max: 120 },
      { type: 'text', id: 'newsletter_text', label: 'Newsletter text', default: 'New arrivals, offers and stories. No spam, unsubscribe any time.', max: 200 },
      { type: 'text', id: 'payments', label: 'Payment methods (comma separated)', default: FOOTER_PAYMENTS, max: 200 },
      { type: 'toggle', id: 'back_to_top', label: 'Show "Back to top"', default: true },
      { type: 'text', id: 'copyright', label: 'Copyright line', default: '', max: 120 },
      scheme(3),
    ],
    blocks: {
      brand: { name: 'Brand & tagline', fields: [{ type: 'richtext', id: 'text', label: 'Tagline', default: '' }], limit: 1 },
      text: { name: 'Text', fields: [{ type: 'text', id: 'heading', label: 'Heading', default: 'About', max: 60 }, { type: 'richtext', id: 'text', label: 'Text', default: '' }], limit: 3 },
      links: {
        name: 'Links',
        fields: [
          { type: 'text', id: 'heading', label: 'Heading', default: 'Shop', max: 60 },
          { type: 'select', id: 'source', label: 'Links from', options: ['Footer menu', 'Main menu', 'Lines below'], default: 'Footer menu' },
          { type: 'textarea', id: 'items', label: 'One link per line: Label | /link', default: 'Shop all | /collections/all\nAbout us | /pages/about', max: 1000 },
        ],
        limit: 3,
      },
      contact: { name: 'Contact details', fields: [{ type: 'text', id: 'heading', label: 'Heading', default: 'Contact', max: 60 }], limit: 1 },
    },
    defaultBlocks: [{ type: 'brand' }, { type: 'links' }, { type: 'contact' }],
  },
}

// Every section takes its own CSS, last in its settings (like Shopify).
for (const def of Object.values(SECTIONS)) {
  if (!def.fields.some((f) => f.id === 'adv_desktop')) def.fields.push(...ADVANCED)
  if (!def.fields.some((f) => f.type === 'css')) def.fields.push(CUSTOM_CSS)
}

/** Sections a person may add to a group on a template. */
export function addableSections(group: GroupId, template: TemplateId): string[] {
  return Object.keys(SECTIONS).filter((k) => {
    const d = SECTIONS[k]
    if (d.group !== group) return false
    if (d.templates && !d.templates.includes(template)) return false
    return !(d.required && d.templates) // main_product etc. come with the template
  })
}

export function fieldDefaults(fields: Field[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of fields) {
    if ('default' in f && f.default !== undefined) out[f.id] = f.default
    else if (f.type === 'heading') continue
    else if (f.type === 'image' || f.type === 'link' || f.type === 'text' || f.type === 'textarea' || f.type === 'richtext' || f.type === 'css') out[f.id] = ''
  }
  return out
}
