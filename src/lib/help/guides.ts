// In-app help: one guide per page. Shown by the "How it works" button on
// every page and listed in the Help Center (/help). Plain words, written
// for a small-business owner who has never used a CRM.

export interface Guide {
  /** Same id as the page's module (lib/navigation/modules.ts), or "settings" / "help". */
  id: string
  title: string
  href: string
  /** What the page is for, in one or two sentences. */
  purpose: string
  /** How to use it, in order. */
  steps: string[]
  /** Every option on the page and what it does. */
  options: { name: string; what: string }[]
  tips?: string[]
}

export const GUIDES: Guide[] = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    href: '/dashboard',
    purpose: "Today's numbers at a glance: new chats, how fast your team replies, deals and campaigns, and the setup steps you haven't finished yet.",
    steps: [
      'Open Dashboard first thing every day.',
      'If you see "Get set up", finish each step there (connect WhatsApp, add contacts, get a template approved, invite a teammate).',
      'Switch Today / 7 days / 30 days / 90 days at the top right to compare periods.',
      'Use + New to quickly create something without leaving the page.',
    ],
    options: [
      { name: 'Get set up', what: 'Your first four steps. It disappears when all are done.' },
      { name: 'Period buttons', what: 'Change the time range for every number on the page.' },
      { name: '+ New', what: 'Shortcut to create something without leaving the page.' },
    ],
    tips: ['The numbers fill in as customers message you on WhatsApp.'],
  },
  {
    id: 'brief',
    title: 'Daily brief',
    href: '/brief',
    purpose: 'An AI summary of what happened since yesterday and what needs you today, so you do not have to check every page.',
    steps: ['Open it in the morning.', 'Read "Needs you today" first: buyers waiting, unpaid invoices, follow-ups due.', 'Tap any item to go straight to it.'],
    options: [{ name: 'Brief sections', what: 'What happened, money in, buyers waiting and tasks due, each with a link.' }],
    tips: ['The brief uses the AI you set up in Settings → AI agents setup.'],
  },
  {
    id: 'notifications',
    title: 'Alerts',
    href: '/notifications',
    purpose: 'Every important event in one list: new orders, payments, buyers who need a person, new leads and follow-ups.',
    steps: ['Open an alert to jump to the order, chat or lead.', 'Mark alerts read when you have handled them.', 'Use Settings (top right) to choose which alerts you get and where (bell, phone, browser).'],
    options: [
      { name: 'Settings', what: 'Turn each kind of alert on or off, set quiet hours, and choose phone or browser pop-ups.' },
      { name: 'Mark read', what: 'Clears handled alerts and the red count.' },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks',
    href: '/tasks',
    purpose: "Reminders for you and your team (call this buyer, send samples, chase payment), plus the follow-up agent that chases quotes buyers haven't paid.",
    steps: ['Add a task with a title, a due date and who does it.', 'Tick it when done.', 'Turn on the follow-up agent so unpaid quotes get a polite reminder automatically.'],
    options: [
      { name: 'New task', what: 'Title, due date and time, and the teammate it belongs to.' },
      { name: 'Follow-up agent', what: 'Sends reminders on WhatsApp for quotes that are still unpaid.' },
    ],
  },
  {
    id: 'inbox',
    title: 'WhatsApp inbox',
    href: '/inbox',
    purpose: 'All your WhatsApp chats in one shared inbox. Your whole team works from one number, and the AI can answer for you.',
    steps: [
      'Connect your WhatsApp Business number in Settings → WhatsApp (one click).',
      'Open a chat on the left, read it in the middle, and see the buyer on the right.',
      'Type a reply, or use a quick reply or template.',
      'Assign the chat to a teammate, or let the AI agent answer.',
    ],
    options: [
      { name: '+ → Send products', what: 'Send product cards from your WhatsApp catalog: one, up to 30, or the whole catalog. Buyers add to cart and the order lands in Stores → Orders. Set it up in Settings → WhatsApp → WhatsApp shop.' },
      { name: '+ → Send a form', what: 'Send a form the buyer fills in inside WhatsApp (quote, booking, feedback, delivery details). Make forms in Settings → WhatsApp → Forms.' },
      { name: 'Attach → Saved media', what: 'Price lists, catalogues and photos saved once, sent in two taps.' },
      { name: 'Notes (chat header)', what: 'Notes only your team sees, never sent to the buyer.' },
      { name: 'Snooze (chat header)', what: 'Hide a chat until later; it comes back sooner if the buyer writes. See them under the Snoozed filter.' },
      { name: 'Instagram and Messenger chats', what: 'With your Facebook Page connected (Settings → Social pages), DMs land here too, marked with the Instagram or Messenger badge. Reply as usual; pick a channel with the "All channels" menu.' },
      { name: 'Automatic replies (Settings → Inbox)', what: 'Welcome message for new buyers, business hours with an away message, and STOP / START so buyers can unsubscribe from broadcasts.' },
      { name: 'Website chat button (Settings → WhatsApp)', what: 'Copy one piece of code to put a WhatsApp button on your website.' },
      { name: 'Call (chat header)', what: 'Call the buyer on WhatsApp, or ask their permission first. Incoming calls ring at the bottom right; turn calling on in Settings → WhatsApp → WhatsApp calling.' },
      { name: 'Filters (All, Unread, Waiting for reply, Unassigned)', what: 'Show only the chats you need to act on.' },
      { name: 'Templates', what: 'Approved WhatsApp messages. Needed to message someone who has not written to you in the last 24 hours.' },
      { name: 'Quick replies', what: 'Saved answers you send with one tap.' },
      { name: 'Buyer panel (right)', what: 'Contact details, tags, notes, leads and orders for this buyer.' },
    ],
    tips: ['WhatsApp only lets you send free text within 24 hours of the buyer’s last message. After that, send a template.'],
  },
  {
    id: 'mail',
    title: 'Mail',
    href: '/mail',
    purpose: 'Your business email (sales@, info@…) inside OrchidBird, next to your WhatsApp chats, leads and buyers. AI agents can sort mail and draft replies.',
    steps: ['Click Connect a mailbox and choose your provider (Titan, Google Workspace, Zoho, Microsoft 365, Hostinger, GoDaddy or any IMAP).', 'Read, reply and send as usual.', 'Optional: open Agents to let an AI sort new mail and write replies for your review.'],
    options: [
      { name: 'Connect a mailbox', what: 'Adds an email account. You enter its password on the provider’s screen.' },
      { name: 'Agents', what: 'AI that labels mail (lead, order, support…) and drafts replies in your voice.' },
      { name: 'Review queue', what: 'Replies the agent wrote, waiting for your OK.' },
    ],
  },
  {
    id: 'leads',
    title: 'Leads',
    href: '/leads',
    purpose: 'Every enquiry in one list, scored hot, warm or cold, with an AI reply and follow-up reminders, so no buyer is forgotten.',
    steps: [
      'Leads arrive by themselves from WhatsApp, your lead links, Instagram and Facebook.',
      'Open a lead to see the chat, send a quote and set the next follow-up.',
      'Move it along: New → Contacted → Qualified → Quoted → Won or Lost.',
      'Use Get leads to share your enquiry form and get-a-quote links.',
    ],
    options: [
      { name: 'Leads tab', what: 'The list or board of every lead, with filters by stage and score.' },
      { name: 'Get leads tab', what: 'Your share links and the ways to bring in leads: website code, instant WhatsApp reply, Instagram & Facebook, bookings, cart recovery, referrals.' },
      { name: 'Report tab', what: 'Where leads come from and how many you win.' },
      { name: '+ Lead / Upload', what: 'Add a lead by hand, or import a list.' },
    ],
  },
  {
    id: 'buyers',
    title: 'Buyers',
    href: '/buyers',
    purpose: 'Who actually buys from you, ranked by money spent and how recently, so you know who to look after and who to win back.',
    steps: ['Buyers fill in as orders are paid (invoices and marketplace orders).', 'Click a buyer to see chats, quotes, orders, invoices and payments on one page.', 'Open Segments to pick a ready group (for example "Gone quiet") and send them an offer.'],
    options: [
      { name: 'Score A', what: 'Spent $1,000 or more, or 3+ orders, and bought in the last 4 months.' },
      { name: 'Score B / C', what: 'B bought this year; C bought before this year.' },
      { name: 'Segments', what: 'Top buyers, Gone quiet, Bought once, Repeat buyers, Never bought, and buyers by country.' },
      { name: 'Possible duplicates', what: 'The same person saved twice, so you can clean up.' },
    ],
  },
  {
    id: 'contacts',
    title: 'Contacts',
    href: '/contacts',
    purpose: 'Your address book: everyone who messaged you or that you imported, with tags and custom fields.',
    steps: ['People who message you on WhatsApp are added automatically.', 'Import a CSV with Import, or add one with Add Contact.', 'Tag contacts (for example "wholesale", "VIP") to use in broadcasts.'],
    options: [
      { name: 'Import', what: 'Upload a spreadsheet of names, phones and emails.' },
      { name: 'Custom fields', what: 'Add your own fields, such as GST number or city.' },
      { name: 'Filter by tags', what: 'Show only contacts with certain tags.' },
    ],
  },
  {
    id: 'outbox',
    title: 'Buyer messages',
    href: '/outbox',
    purpose: 'Messages the AI agents want to send buyers (order updates, offers, review requests). Nothing reaches a buyer until you press Send.',
    steps: ['Open Waiting to see drafts.', 'Read each one, edit if needed, then Send or Skip.', 'Use Settings to choose which messages the agents may draft.'],
    options: [
      { name: 'Waiting', what: 'Drafts ready for your OK.' },
      { name: 'Done', what: 'What was sent or skipped.' },
      { name: 'Offer', what: 'Make an offer message for a group of buyers.' },
      { name: 'Settings', what: 'Which kinds of messages the agents prepare.' },
    ],
  },
  {
    id: 'agents',
    title: 'AI agents',
    href: '/agents',
    purpose: 'Your AI team at work: what each agent did, chats waiting for a person, follow-ups sent and tasks done.',
    steps: ['Set up your AI first in Settings → AI agents setup (choose a provider and add your key).', 'Write your business instructions there: what you sell, prices, delivery and policies.', 'Watch this page to see what the agents are doing and step in when a chat needs you.'],
    options: [
      { name: 'Setup', what: 'Opens Settings → AI agents setup.' },
      { name: 'Waiting for you', what: 'Chats the AI handed to a person.' },
    ],
    tips: ['The AI only quotes prices and delivery terms you give it in your instructions or products. Keep them up to date.'],
  },
  {
    id: 'broadcasts',
    title: 'Broadcasts',
    href: '/broadcasts',
    purpose: 'Send one WhatsApp message to many contacts at once, such as a new stock alert or an offer.',
    steps: ['Click New Broadcast.', 'Choose an approved template (WhatsApp requires one for broadcasts).', 'Choose who gets it (all contacts, tags or a segment) and personalise the name.', 'Send now or schedule it, then watch delivered and read counts.'],
    options: [
      { name: 'Template', what: 'The approved message to send. Make one in Settings → Templates.' },
      { name: 'Audience', what: 'Who receives it.' },
      { name: 'Schedule', what: 'Send later at a set time.' },
    ],
    tips: ['Only message people who agreed to hear from you; WhatsApp may block numbers that get many reports.'],
  },
  {
    id: 'social',
    title: 'Social',
    href: '/social',
    purpose: 'Plan, write and schedule posts for Facebook, Instagram, Threads, LinkedIn, Pinterest, Google Business, YouTube and TikTok from one place.',
    steps: ['Open Accounts and click Connect on each network you use.', 'Click Create post, add a photo or video and a caption (AI can write it).', 'Pick the networks and a time, then schedule.', 'Optional: turn on Auto daily post to post a product every day.'],
    options: [
      { name: 'Overview', what: 'What is scheduled, posted and failed.' },
      { name: 'Create', what: 'Write a post with a live preview for each network.' },
      { name: 'Calendar', what: 'See and move posts by day.' },
      { name: 'Posts', what: 'Every post and its status.' },
      { name: 'Google', what: 'Your Google Business reviews and updates.' },
      { name: 'Accounts', what: 'Connect networks, auto daily post, caption style and comments-to-leads.' },
    ],
  },
  {
    id: 'ads',
    title: 'Ads',
    href: '/ads',
    purpose: 'Run and watch ads on Meta (Facebook and Instagram), Google and Apple, and see the leads they bring.',
    steps: ['Open Ad accounts and connect your ad account.', 'Start from a Ready plan or click New campaign.', 'Set the budget, countries and what to promote, then publish.', 'Check results and pause what does not work.'],
    options: [
      { name: 'Campaigns', what: 'Your campaigns with spend and results.' },
      { name: 'Ready plans', what: 'Pre-filled campaigns you can start from.' },
      { name: 'Ad accounts', what: 'Connect Meta, Google or Apple ads.' },
    ],
    tips: ['Ads spend real money from your ad account. Start with a small daily budget.'],
  },
  {
    id: 'email-campaigns',
    title: 'Email campaigns',
    href: '/email-campaigns',
    purpose: 'Send one email (newsletter, offer, price list) to many contacts, with unsubscribe and bounce protection built in.',
    steps: ['Set up sending once in Settings → Email sending.', 'Click New campaign, write the email and choose who gets it.', 'Send a test to yourself, then send or schedule.'],
    options: [
      { name: 'Sending setup', what: 'Connect your sending service and verify your domain.' },
      { name: 'New campaign', what: 'Write and send an email to a group.' },
    ],
    tips: ['Only verified email addresses are sent to, which keeps your emails out of spam.'],
  },
  {
    id: 'automations',
    title: 'Automations',
    href: '/automations',
    purpose: '"If this happens, do that": for example, greet new contacts, reply when you are closed, or remind buyers who have not replied.',
    steps: ['Start from a template (Welcome message, Out of office, Lead qualifier, Follow-up reminder) or click Create automation.', 'Choose the trigger (what starts it) and the steps (what it does).', 'Turn it on and check its log to see it working.'],
    options: [
      { name: 'Templates', what: 'Ready automations you can switch on.' },
      { name: 'Logs', what: 'Every time an automation ran and what it did.' },
    ],
  },
  {
    id: 'apps',
    title: 'Apps',
    href: '/apps',
    purpose: 'Connect OrchidBird to your channels, payments and tools (marketplaces, payment gateways, shipping and more).',
    steps: ['Browse or search for the app you use.', 'Click it and follow its connect steps.', 'Use the Connected filter to see what is already set up.'],
    options: [{ name: 'Categories', what: 'Filter apps by type.' }],
  },
  {
    id: 'channels',
    title: 'Stores',
    href: '/store',
    purpose: 'Your online store: products, orders, customers, discounts, themes, payments and marketplaces, like Shopify inside OrchidBird.',
    steps: [
      'Add your products in Products (photo, price, options, stock).',
      'Choose a theme in Online Store → Themes and click Customize.',
      'Turn on payments in Settings → Payments (Razorpay, Stripe, PayPal, cash on delivery or bank/UPI transfer).',
      'Turn on your store link in Catalogue link, or connect your own domain.',
      'Pack and ship orders from Orders.',
    ],
    options: [
      { name: 'Orders', what: 'Every order from your store and marketplaces; mark packed, shipped, and paid for cash-on-delivery or transfer orders.' },
      { name: 'Products', what: 'What you sell, with prices, options and stock.' },
      { name: 'Customers', what: 'Store customers and their orders.' },
      { name: 'Discounts', what: 'Discount codes for checkout.' },
      { name: 'Content', what: 'Pages, blog posts, menus and files.' },
      { name: 'Markets', what: 'Languages and currencies for buyers in other countries.' },
      { name: 'Online Store', what: 'Themes, domains, SEO and app embeds.' },
      { name: 'Marketplaces', what: 'Connect Etsy, eBay and others.' },
      { name: 'Settings', what: 'Payments, shipping, taxes and customer accounts.' },
    ],
  },
  {
    id: 'share',
    title: 'Themes',
    href: '/store/themes',
    purpose: "Your store's look. Pick a theme, then change colours, fonts, sections, pages and menus without code.",
    steps: ['Browse the theme store and click Preview demo to try one.', 'Click Add to library, or Customize your current theme.', 'In the editor, change sections, text, photos and colours, then Save.', 'Publish a library theme when it is ready, so your live store never breaks while you work.'],
    options: [
      { name: 'Current theme', what: 'The theme buyers see now. Customize opens the editor.' },
      { name: 'Theme library', what: 'Draft themes you can edit safely and publish later.' },
      { name: 'Add theme', what: 'Start from a free theme or upload a theme file.' },
    ],
  },
  {
    id: 'products',
    title: 'Products & stock',
    href: '/store/products',
    purpose: 'Everything you sell, with photos, prices, options (size, colour) and stock levels. The AI bot, store and invoices all use this list.',
    steps: ['Click Add product.', 'Add a photo, name, description and price.', 'Add options such as size or colour, each with its own price and stock.', 'Save. It appears on your store and the bot can quote it.'],
    options: [
      { name: 'Options', what: 'Variants of one product, each with a price and stock.' },
      { name: 'Stock', what: 'How many you have; you get a low-stock alert.' },
    ],
  },
  {
    id: 'export',
    title: 'Export & quotes',
    href: '/export',
    purpose: 'Export desk: raw lots, production, finished stock, USD quotes with payment links, and profit.',
    steps: ['Record raw lots and production batches.', 'Make a quote for a buyer and send it on WhatsApp with a payment link.', 'Paid quotes show profit at the live rate.'],
    options: [
      { name: 'Quotes & orders', what: 'Make and track quotes.' },
      { name: 'Stock', what: 'Finished pieces on hand.' },
      { name: 'Raw lots', what: 'Material bought and its cost.' },
    ],
  },
  {
    id: 'invoices',
    title: 'Invoices',
    href: '/invoices',
    purpose: 'Proforma and commercial invoices, numbered for you, from a quote, a store order or typed in, shared as a PDF or on WhatsApp.',
    steps: ['Click Your details once and enter your business name, address, tax number and bank details.', 'Click New invoice and choose: from a quote, from a store order, or type it in.', 'Choose proforma (before payment) or commercial (final).', 'Download the PDF or send it on WhatsApp, then mark it paid.'],
    options: [
      { name: 'Your details', what: 'What prints on every invoice: name, address, GST/tax number, bank.' },
      { name: 'Proforma / Commercial', what: 'Proforma asks for payment; commercial is the final invoice.' },
      { name: 'Paid / Unpaid', what: 'Track who has paid.' },
    ],
  },
  {
    id: 'finance',
    title: 'Finance',
    href: '/finance',
    purpose: 'Your money in one place: expenses, supplier payments, money received, GST & LUT summary and cash flow.',
    steps: ['Add expenses and supplier payments as they happen.', 'Record money received (with e-BRC / FIRC for exports).', 'Open GST & LUT each month for your summary, and Cash flow to see money in and out.'],
    options: [
      { name: 'Expenses', what: 'Rent, salaries, shipping and other costs.' },
      { name: 'Supplier payments', what: 'What you paid suppliers.' },
      { name: 'Export receipts', what: 'Money received from buyers abroad.' },
      { name: 'GST & LUT', what: 'Monthly tax summary.' },
      { name: 'Cash flow', what: 'In minus out, month by month.' },
    ],
  },
  {
    id: 'analytics',
    title: 'Reports',
    href: '/analytics',
    purpose: 'How your business is doing: sales by month with a forecast, top countries and products, lead sources, the AI bot and what to restock.',
    steps: ['Open Sales & forecast for the big picture.', 'Check Countries and Products to see what sells where.', 'Use Stock plan to see what to make or buy next.'],
    options: [
      { name: 'Sales & forecast', what: 'Monthly sales and next month’s estimate.' },
      { name: 'Countries / Products', what: 'Where buyers are and what they buy.' },
      { name: 'Lead sources', what: 'Which channels bring leads.' },
      { name: 'Bot', what: 'How many chats the AI handled and handed over.' },
      { name: 'Stock plan', what: 'Days of stock left and what to reorder.' },
    ],
  },
  {
    id: 'mcp',
    title: 'Use OrchidBird in Claude, ChatGPT and other AI apps (MCP)',
    href: '/settings?tab=ai#mcp',
    purpose: 'Connect OrchidBird to an AI assistant you already use, like Claude or ChatGPT, through MCP. Then ask it in plain words to check your inbox, find a buyer, update a lead, add a task or check stock, without opening OrchidBird.',
    steps: [
      'Open Settings → AI agents setup and scroll to "Use OrchidBird inside your AI assistant".',
      'Copy the server URL (https://orchidbird.com/api/mcp).',
      'Pick your app (Claude, ChatGPT, Claude Code, Cursor, VS Code or Gemini CLI) and follow its 2 or 3 steps.',
      'Claude, ChatGPT and VS Code ask you to sign in to OrchidBird and press Allow. Claude Code, Cursor and Gemini CLI use an API key instead: make one with the mcp:full scope in Settings → API keys.',
      'In your AI app, ask: "Give me my OrchidBird overview". If it answers with your numbers, you are connected.',
    ],
    options: [
      { name: 'Read', what: 'Overview, WhatsApp chats and messages, contacts, leads, tasks, products and stock, raw lots, orders, invoices, quotations, email campaigns, social posts and ad campaigns.' },
      { name: 'Write inside OrchidBird', what: 'Save or update contacts, leads, tasks and notes, log lead activity, change stock, update quotations and invoice status, mark chats done or assign them.' },
      { name: 'Reach outside OrchidBird', what: 'Send a WhatsApp message or template, start an email campaign, post to social media, or turn an ad on or off. These tools are marked as reaching real people, so your AI app shows you what will go out and asks before it runs them.' },
      { name: 'Who it acts as', what: 'The AI works in the workspace you signed in to (or the one the API key belongs to). Only connect it on accounts you control, and remove it when you no longer use it.' },
      { name: 'Disconnect', what: 'Remove the connector in your AI app, or delete the API key in Settings → API keys. Access stops at once.' },
    ],
    tips: [
      'Try: "Which buyers wrote on WhatsApp today and still wait for a reply?"',
      'Try: "Make a task to call Ana tomorrow at 11 and add a note that she wants 20 pieces."',
      'Try: "Which products are below their stock alert?"',
      'Try: "Draft a WhatsApp reply to the last message from +91 98765 43210, but don\'t send it yet."',
      'Not connecting? Check you signed in to the right OrchidBird workspace, and that an API key has the mcp:full scope.',
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    href: '/settings',
    purpose: 'Set up your workspace: your profile, WhatsApp, AI, templates, team, billing, menu and more.',
    steps: ['Connect WhatsApp in WhatsApp.', 'Set up your AI in AI agents setup.', 'Invite your team in Team members.', 'Hide sections you do not use in Menu.'],
    options: [
      { name: 'Your profile / Login & security', what: 'Your name, photo, password and sessions.' },
      { name: 'Appearance / Alerts', what: 'Light or dark look, and which alerts you get.' },
      { name: 'WhatsApp', what: 'Connect your WhatsApp Business number.' },
      { name: 'AI agents setup', what: 'AI provider, key and your business instructions.' },
      { name: 'Templates / Quick replies', what: 'Approved WhatsApp messages and saved answers.' },
      { name: 'Team members', what: 'Invite people and set their role (admin, agent, viewer).' },
      { name: 'Plan & billing', what: 'Your plan, trial and payment.' },
      { name: 'Email sending / verification', what: 'Send email campaigns and clean your list.' },
      { name: 'Menu', what: 'Show or hide sections for your whole team.' },
    ],
  },
]

export const guideFor = (id: string | null | undefined) => GUIDES.find((g) => g.id === id) ?? null

/** The welcome tour for a new workspace. */
export const TOUR: { title: string; text: string; href?: string; cta?: string }[] = [
  { title: 'Welcome to OrchidBird', text: 'Your WhatsApp inbox, leads, store, invoices, social posts and AI assistant in one app. This 1-minute tour shows you where everything is.' },
  { title: '1. Connect WhatsApp', text: 'Link your WhatsApp Business number in one click. Every chat then lands in your shared inbox.', href: '/settings?tab=whatsapp', cta: 'Connect WhatsApp' },
  { title: '2. Add your products', text: 'Add what you sell with photos and prices. Your store, invoices and AI bot all use this list.', href: '/store/products', cta: 'Add products' },
  { title: '3. Let the AI help', text: 'Tell the AI about your business, prices and delivery. It answers buyers, takes orders and follows up, and hands over when a person is needed.', href: '/settings?tab=ai', cta: 'Set up AI' },
  { title: '4. Find anything fast', text: 'Press Ctrl+K (⌘K on Mac) or use Search to jump to any page. Every page has a "How it works" button with step-by-step help.', href: '/help', cta: 'Open Help Center' },
]
