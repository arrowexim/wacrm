import { supabaseAdmin } from './admin-client'
import { loadAiConfig } from './config'
import { buildConversationContext } from './context'
import { retrieveKnowledge } from './knowledge'
import { generateReply } from './generate'
import { buildSystemPrompt } from './defaults'
import { usesHairCatalog } from '@/lib/account/hair-catalog'
import { botShopLink, orderFormLink } from '@/lib/leads/capture-data'
import { buildHandoffSummary } from './handoff'
import { logAiUsage } from './usage'
import { latestUserMessage } from './query'
import {
  engineSendMedia,
  engineSendText,
  loadAccountMetaCredentials,
} from '@/lib/flows/meta-send'
import { parseReplyActions } from '@/lib/sales/reply-actions'
import { mergeBotPhotos, type BotPhotoRow } from '@/lib/share'
import { QuoteError, formatQuote, quoteOrder } from '@/lib/sales/pricing'
import { catalogForChat, resolveCatalogItems } from '@/lib/sales/catalog'
import { createPaymentLink } from '@/lib/sales/payment-link'
import { createQuotation, readyStockSummary } from '@/lib/export/quotations'
import { stockNeeds } from '@/lib/export/costing'
import { alertOwner, inboxLink } from '@/lib/sales/owner-alert'
import { sendReactionMessage, sendTypingIndicator } from '@/lib/whatsapp/meta-api'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { isPhoneSkipped, parseSkipPrefixes } from './skip-prefixes'
import { ACK_REACTION_EMOJI, isSimpleAcknowledgement } from './acknowledgement'
import { isAccountLocked } from '@/lib/billing/billing'

interface DispatchArgs {
  /** Tenancy key — drives config, contact, and whatsapp_config lookups. */
  accountId: string
  conversationId: string
  contactId: string
  /** The account's WhatsApp config owner, used for the outbound send's
   *  audit columns (mirrors how the flow runner passes it through). */
  configOwnerUserId: string
  /** Meta's wamid of the customer message we're replying to. When set,
   *  a typing indicator (which also marks it read) is shown while the
   *  reply is generated. Optional so older callers keep working. */
  inboundMessageId?: string
}

/**
 * AI auto-reply for a freshly-arrived inbound message.
 *
 * Invoked from the WhatsApp webhook's `after()` block, only when no
 * deterministic flow consumed the message (flows win). Mirrors the flow
 * runner's contract: it owns its try/catch and NEVER throws — a failing
 * or slow LLM call must not affect the webhook's 200 to Meta.
 *
 * Eligibility gates (any → silent no-op):
 *   - AI off / auto-reply disabled for the account
 *   - a human agent is assigned (they own the thread)
 *   - auto-reply was disabled for this conversation (prior handoff)
 *   - the per-conversation reply cap is reached
 *   - there's nothing to reply to
 *
 * The 24h WhatsApp session window is inherently open here — we're
 * reacting to a customer message that just landed — so no separate
 * window check is needed.
 */
/** Sent when the AI hands a chat to a person without an answer of its own. */
export const HANDOFF_HOLDING_REPLY =
  "Thank you for your message! We've received it and our team will get back to you shortly with all the details."

export async function dispatchInboundToAiReply(
  args: DispatchArgs,
): Promise<void> {
  const {
    accountId,
    conversationId,
    contactId,
    configOwnerUserId,
    inboundMessageId,
  } = args

  try {
    const db = supabaseAdmin()

    const config = await loadAiConfig(db, accountId)
    if (!config || !config.autoReplyEnabled) return
    // No AI replies once the trial or plan has ended; messages still arrive.
    if (await isAccountLocked(db, accountId)) return

    // Deterministic, user-configured responders win over the LLM — the
    // caller already excludes messages a Flow consumed. Message-level
    // automations (`new_message_received` / `keyword_match`) are
    // dispatched independently for this same inbound and may send their
    // own reply, so if the account has any active one we stand down to
    // avoid double-texting the customer. (Relationship triggers like
    // `first_inbound_message` don't count — they're not per-message
    // auto-responders.)
    const { data: autoResponders } = await db
      .from('automations')
      .select('id')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .in('trigger_type', ['new_message_received', 'keyword_match'])
      .limit(1)
    if (autoResponders && autoResponders.length > 0) return

    const { data: conv, error: convErr } = await db
      .from('conversations')
      .select('assigned_agent_id, ai_autoreply_disabled, ai_reply_count, ai_handoff_summary')
      .eq('id', conversationId)
      .maybeSingle()
    if (convErr || !conv) return
    // A person is actively handling this chat: stay out of their way.
    if (await humanRepliedRecently(db, conversationId)) return
    // Turned off by hand (no handoff note) → stay off. A pause the bot
    // put on itself after a handoff is NOT permanent: if nobody from the
    // team has replied, the bot keeps answering so the buyer is never
    // left waiting on a price or a payment link.
    if (conv.ai_autoreply_disabled && !conv.ai_handoff_summary) return

    // Country-code opt-out (AI_AUTOREPLY_SKIP_PREFIXES, e.g. "91"):
    // leave those contacts for a human.
    const skipPrefixes = parseSkipPrefixes(process.env.AI_AUTOREPLY_SKIP_PREFIXES)
    if (skipPrefixes.length > 0) {
      const { data: contact } = await db
        .from('contacts')
        .select('phone')
        .eq('id', contactId)
        .maybeSingle()
      // AI_AUTOREPLY_TEST_NUMBERS: owner's own test phones always get the bot.
      const testNumbers = parseSkipPrefixes(process.env.AI_AUTOREPLY_TEST_NUMBERS)
      const digits = String(contact?.phone ?? '').replace(/\D/g, '')
      const isTest = testNumbers.some((n) => n === digits)
      if (!isTest && isPhoneSkipped(contact?.phone, skipPrefixes)) return
    }
    // Cheap early-out; the authoritative cap check is the atomic claim
    // below (this read can race a concurrent inbound).
    if (conv.ai_reply_count >= config.autoReplyMaxPerConversation) return

    const messages = await buildConversationContext(db, conversationId)
    if (messages.length === 0) return

    // A bare "thanks" / "ok" / 👍 gets a free emoji reaction instead of a
    // paid reply (Meta bills replies in the service window, not reactions).
    if (inboundMessageId && isSimpleAcknowledgement(latestUserMessage(messages))) {
      await reactToAcknowledgement(db, accountId, contactId, inboundMessageId)
      return
    }

    // Account-wide throttle on the shared BYO key. The per-conversation
    // cap bounds one thread; this bounds a burst across many threads (a
    // marketing blast landing 200 replies at once) so we never run the
    // owner's key past the provider's rate limit. Over the limit → skip
    // the auto-reply; the inbound still sits in the inbox for a human.
    const acctLimit = checkRateLimit(
      `ai-autoreply:${accountId}`,
      RATE_LIMITS.aiAutoReplyAccount,
    )
    if (!acctLimit.success) {
      console.warn(
        `[ai auto-reply] account ${accountId} hit the per-account rate limit — skipping this inbound.`,
      )
      return
    }

    // Every gate has passed — we're committed to attempting a reply, so
    // show the customer "typing…" (and mark their message read) while the
    // retrieval + LLM round trips run. Meta clears the indicator after
    // 25 s or when our reply lands, whichever is first, so there's
    // nothing to undo on the handoff / no-text path. Strictly
    // best-effort: a failed indicator must never cost us the reply.
    if (inboundMessageId) {
      await showTypingIndicator(db, accountId, inboundMessageId)
    }

    // Ground the reply in the account's knowledge base (best-effort).
    const knowledge = await retrieveKnowledge(
      db,
      accountId,
      config,
      latestUserMessage(messages),
    )

    const stockSummary = await readyStockSummary(db, accountId).catch((err) => {
      console.warn('[ai auto-reply] stock summary failed (continuing):', err)
      return null
    })

    // The business's own shop link wins over the get-a-quote form, so buyers
    // see the business's website, not the app's address.
    const shopUrl = await botShopLink(db, accountId).catch(() => null)
    const orderFormUrl = shopUrl ? null : await orderFormLink(db, accountId, conversationId).catch(() => null)

    // Catalog products the buyer is talking about (wigs, closures, double
    // drawn…), with real prices, from the last few buyer messages.
    const recentBuyerText = messages.filter((m) => m.role === 'user').slice(-4).map((m) => m.content).join('\n')
    const catalog = await catalogForChat(db, accountId, recentBuyerText).catch((err) => {
      console.warn('[ai auto-reply] catalog lookup failed (continuing):', err)
      return null
    })

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
      stockSummary,
      orderFormUrl,
      shopUrl,
      catalog,
      hairCatalog: await usesHairCatalog(db, accountId),
    })

    let generated: Awaited<ReturnType<typeof generateReply>>
    try {
      generated = await generateWithRetry({ config, systemPrompt, messages })
    } catch (err) {
      // The model failed twice (timeout / provider error). Never leave
      // the buyer with silence: send a holding line and alert the owner.
      console.error('[ai auto-reply] generation failed twice:', err)
      await engineSendText({
        accountId,
        userId: configOwnerUserId,
        conversationId,
        contactId,
        text: HANDOFF_HOLDING_REPLY,
        aiGenerated: true,
      }).catch((e) => console.warn('[ai auto-reply] holding reply failed:', e))
      void alertOwner({
        accountId,
        kind: 'buyer',
        title: 'Bot could not answer - reply needed',
        message: `${await contactLabel(db, contactId)}\n${latestUserMessage(messages).slice(0, 400)}`,
        priority: 'high',
        click: inboxLink(conversationId),
      })
      return
    }
    const { text, handoff, usage } = generated

    // Record token spend on the account's BYO key. Fire-and-forget so it
    // never adds latency to the customer-facing send: `logAiUsage`
    // swallows its own errors, so the floating promise can't reject.
    // Logged regardless of handoff — the provider call happened either
    // way.
    void logAiUsage(db, {
      accountId,
      conversationId,
      mode: 'auto_reply',
      provider: config.provider,
      model: config.model,
      usage,
    })

    if (handoff || !text) {
      // The model can't (or shouldn't) answer — stop auto-replying on
      // this thread and hand it to a human. We (a) pause the bot here
      // (sticky until re-enabled), (b) route the conversation to the
      // configured handoff agent — null leaves it in the shared queue —
      // and (c) leave a short internal note so whoever picks it up has
      // context. Assigning fires the `on_conversation_assigned` trigger,
      // which notifies the agent.
      // Never leave the buyer with silence: send what the model could
      // answer, or a short holding line, before handing over.
      try {
        await engineSendText({
          accountId,
          userId: configOwnerUserId,
          conversationId,
          contactId,
          text: text || HANDOFF_HOLDING_REPLY,
          aiGenerated: true,
        })
      } catch (err) {
        console.warn('[ai auto-reply] handoff reply failed (continuing):', err)
      }
      const summary = buildHandoffSummary({
        messages,
        replyCount: conv.ai_reply_count ?? 0,
      })
      // Note for the team, but the bot is NOT switched off: until someone
      // replies, it keeps answering the buyer's next messages.
      await db
        .from('conversations')
        .update({ ai_handoff_summary: summary })
        .eq('id', conversationId)
      void alertOwner({
        accountId,
        kind: 'buyer',
        title: 'WhatsApp buyer needs you',
        message: `${await contactLabel(db, contactId)}\n${latestUserMessage(messages).slice(0, 400)}`,
        priority: 'high',
        click: inboxLink(conversationId),
      })
      // Only set the assignee when a target is configured AND the thread
      // isn't already owned — never stomp an existing human assignment.
      if (config.handoffAgentId) {
        await db
          .from('conversations')
          .update({ assigned_agent_id: config.handoffAgentId })
          .eq('id', conversationId)
          .is('assigned_agent_id', null)
      }
      return
    }

    if (
      inboundMessageId &&
      (await hasNewerInbound(db, conversationId, inboundMessageId))
    ) {
      return
    }

    // Atomically claim a reply slot: the cap check + increment happen in
    // one UPDATE, so concurrent inbounds can never overshoot the cap. If
    // another inbound just took the last slot, `claimed` is false and we
    // skip the send. (We consume a slot slightly before the send lands —
    // fail-safe: under-reply rather than over-reply.)
    const { data: claimed, error: claimErr } = await db.rpc(
      'claim_ai_reply_slot',
      {
        conversation_id: conversationId,
        max_replies: config.autoReplyMaxPerConversation,
      },
    )
    if (claimErr) {
      // A real error here (vs. losing the cap race) is almost always a
      // deploy issue — e.g. `claim_ai_reply_slot` not EXECUTE-able by the
      // service role, or the migration not applied. Log it loudly: a
      // silent return makes "auto-reply never fires" undiagnosable.
      console.error('[ai auto-reply] claim_ai_reply_slot failed:', claimErr)
      return
    }
    if (claimed !== true) return

    const actions = parseReplyActions(text)
    const send = (body: string) =>
      engineSendText({
        accountId,
        userId: configOwnerUserId,
        conversationId,
        contactId,
        text: body,
        aiGenerated: true,
      })

    if (actions.text) await send(actions.text)

    // Real product photos the bot asked for ([[PHOTO key]]).
    // The account's own photos (Product photos screen) win over the built-in ones.
    // Built-in photos are ARROW EXIM's hair catalogue: never sent for another business.
    const hair = await usesHairCatalog(db, accountId)
    let photos = mergeBotPhotos(null, hair)
    if (actions.photos.length && hair) {
      const { data: own } = await db.from('bot_photos').select('key, image_url, caption, page_url').eq('account_id', accountId)
      photos = mergeBotPhotos(own as BotPhotoRow[] | null, hair)
    }
    for (const key of actions.photos) {
      const photo = photos[key]
      if (!photo) continue
      try {
        await engineSendMedia({
          accountId,
          userId: configOwnerUserId,
          conversationId,
          contactId,
          kind: 'image',
          link: photo.image,
          caption: `${photo.caption}\n${photo.url}`,
        })
      } catch (err) {
        console.warn('[ai auto-reply] product photo send failed:', err)
      }
    }

    // Confirmed order ([[ORDER {...}]]): price it, create a payment link.
    if (actions.order || actions.orderInvalid) {
      await handleOrder({
        db,
        accountId,
        conversationId,
        contactId,
        order: actions.order,
        send,
      })
    }
  } catch (err) {
    console.error('[ai auto-reply] dispatch failed:', err)
  }
}

async function hasNewerInbound(
  db: ReturnType<typeof supabaseAdmin>,
  conversationId: string,
  inboundMessageId: string,
): Promise<boolean> {
  const { data, error } = await db
    .from('messages')
    .select('message_id')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'customer')
    .order('created_at', { ascending: false })
    .limit(1)
  if (error || !data || data.length === 0) return false
  return data[0].message_id !== inboundMessageId
}

/**
 * Best-effort "typing…" for the inbound we're about to answer. Swallows
 * every failure (no WhatsApp config, bad token, Meta 4xx) with a warning
 * — the indicator is cosmetic, the reply is not.
 */
async function showTypingIndicator(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  inboundMessageId: string,
): Promise<void> {
  try {
    const { phoneNumberId, accessToken } = await loadAccountMetaCredentials(
      db,
      accountId,
    )
    await sendTypingIndicator({
      phoneNumberId,
      accessToken,
      messageId: inboundMessageId,
    })
  } catch (err) {
    console.warn('[ai auto-reply] typing indicator failed (continuing):', err)
  }
}


/**
 * Best-effort 👍 reaction on a customer's "thanks" / "ok". Failures are
 * logged and swallowed — the message still sits in the inbox for a human.
 */
async function reactToAcknowledgement(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  contactId: string,
  inboundMessageId: string,
): Promise<void> {
  try {
    const { data: contact } = await db
      .from('contacts')
      .select('phone')
      .eq('id', contactId)
      .maybeSingle()
    if (!contact?.phone) return
    const { phoneNumberId, accessToken } = await loadAccountMetaCredentials(
      db,
      accountId,
    )
    await sendReactionMessage({
      phoneNumberId,
      accessToken,
      to: contact.phone,
      targetMessageId: inboundMessageId,
      emoji: ACK_REACTION_EMOJI,
    })
  } catch (err) {
    console.warn('[ai auto-reply] acknowledgement reaction failed:', err)
  }
}


/** Largest order total the bot may invoice on its own (USD). */
function autoInvoiceMaxUsd(): number {
  const raw = Number(process.env.AUTO_INVOICE_MAX_USD)
  return Number.isFinite(raw) && raw > 0 ? raw : 3000
}

async function contactLabel(
  db: ReturnType<typeof supabaseAdmin>,
  contactId: string,
): Promise<string> {
  const { data } = await db
    .from('contacts')
    .select('name, phone')
    .eq('id', contactId)
    .maybeSingle()
  const phone = data?.phone ? `+${String(data.phone).replace(/^\+/, '')}` : 'unknown number'
  return data?.name ? `${data.name} (${phone})` : phone
}

/** Leave the team a note on this chat. The bot keeps answering until a
 *  person replies (see humanRepliedRecently). */
async function pauseForHuman(
  db: ReturnType<typeof supabaseAdmin>,
  conversationId: string,
  summary: string,
): Promise<void> {
  await db
    .from('conversations')
    .update({ ai_handoff_summary: summary })
    .eq('id', conversationId)
}

/** Hours after a team member's own reply during which the bot stays quiet. */
function humanQuietHours(): number {
  const raw = Number(process.env.AI_HUMAN_QUIET_HOURS)
  return Number.isFinite(raw) && raw >= 0 ? raw : 4
}

/** True when a person (not the bot) sent a message here recently. */
export async function humanRepliedRecently(
  db: ReturnType<typeof supabaseAdmin>,
  conversationId: string,
  now = Date.now(),
): Promise<boolean> {
  const hours = humanQuietHours()
  if (hours === 0) return false
  const since = new Date(now - hours * 3_600_000).toISOString()
  const { data } = await db
    .from('messages')
    .select('id')
    .eq('conversation_id', conversationId)
    .eq('sender_type', 'agent')
    .eq('ai_generated', false)
    .gte('created_at', since)
    .limit(1)
  return Boolean(data && data.length > 0)
}

/** One retry on a failed or timed-out model call. */
async function generateWithRetry(args: Parameters<typeof generateReply>[0]) {
  try {
    return await generateReply(args)
  } catch (first) {
    console.warn('[ai auto-reply] first generation failed, retrying:', first)
    return await generateReply(args)
  }
}

async function handleOrder(args: {
  db: ReturnType<typeof supabaseAdmin>
  accountId: string
  conversationId: string
  contactId: string
  order: import('@/lib/sales/pricing').OrderInput | null
  send: (body: string) => Promise<unknown>
}): Promise<void> {
  const { db, accountId, conversationId, contactId, send } = args
  let { order } = args
  const who = await contactLabel(db, contactId)
  const click = inboxLink(conversationId)
  const fallbackText =
    "Thank you! I'll confirm your exact total and send your secure payment link here shortly."

  // Auto-pricing and invoicing use ARROW EXIM's price list, shipping terms and
  // PayPal account, so they run for its workspace only. Any other business
  // gets the order handed to a person, with what the buyer asked for.
  if (!(await usesHairCatalog(db, accountId))) {
    const items = (order?.items ?? []).map((i) => `${i.qty} × ${i.product === 'catalog' ? 'catalog item' : i.product}${i.length ? ` ${i.length}"` : ''}`).join(', ')
    await send(fallbackText)
    await pauseForHuman(db, conversationId, 'Buyer is ready to order: send them the total and how to pay')
    await alertOwner({ accountId, kind: 'order', title: 'Buyer is ready to order', message: `${who}${items ? `\n${items}` : ''}\nSend the total and a payment link.`, priority: 'high', click })
    return
  }

  let quote
  try {
    if (!order) throw new QuoteError('Order details could not be read')
    // Price catalog items (wigs, closures…) from the CRM, never the model.
    order = await resolveCatalogItems(db, accountId, order).catch((e) => {
      throw new QuoteError(e instanceof Error ? e.message : String(e))
    })
    quote = quoteOrder(order)
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    await send(fallbackText)
    await pauseForHuman(db, conversationId, `Order needs a manual invoice: ${why}`)
    await alertOwner({ accountId, kind: 'order', title: 'Order needs your invoice', message: `${who}\nCould not auto-price: ${why}`, priority: 'high', click })
    return
  }

  const breakdown = formatQuote(quote)
  if (order?.email) {
    // Keep the buyer's email on the contact (only fills an empty field).
    await db.from('contacts').update({ email: order.email }).eq('id', contactId).is('email', null)
  }
  if (quote.total > autoInvoiceMaxUsd()) {
    await send(fallbackText)
    await pauseForHuman(db, conversationId, `Large order $${quote.total.toFixed(2)} - send invoice manually.\n${breakdown}`)
    await alertOwner({ accountId, kind: 'order', title: `Big order $${quote.total.toFixed(0)} - send invoice`, message: `${who}\n${breakdown}`, priority: 'high', click })
    return
  }

  // Save it as a quotation (export desk) so payment reduces stock and
  // books profit. If saving fails, still send a plain payment link.
  let result: Awaited<ReturnType<typeof createPaymentLink>>['result']
  let errors: string[]
  try {
    const created = await createQuotation({
      db,
      accountId: args.accountId,
      userId: null,
      contactId,
      conversationId,
      order: order!,
      source: 'bot',
      buyerLabel: who,
    })
    result = created.link
    errors = created.linkErrors
  } catch (err) {
    console.error('[ai auto-reply] quotation save failed, sending plain link:', err)
    ;({ result, errors } = await createPaymentLink(quote, {
      title: `WhatsApp order - ${quote.pieces} pcs`,
      note: `WhatsApp order from ${who}.\n${breakdown}`,
    }))
  }
  const short = await stockShortfall(db, args.accountId, order!)

  if (!result) {
    await send(fallbackText)
    await pauseForHuman(db, conversationId, `Payment link failed (${errors.join('; ')}). Send manually.\n${breakdown}`)
    await alertOwner({
      accountId,
      kind: 'payment',
      title: `Order $${quote.total.toFixed(0)} - payment link failed`,
      message: `${who}\n${breakdown}\n\nErrors: ${errors.join('; ')}`,
      priority: 'high',
      click,
    })
    return
  }

  const emailed = result.provider === 'paypal' && order?.email ? `\nThe invoice is also in your email (${order.email}).` : ''
  await send(
    `Here's your secure payment link (${result.provider === 'paypal' ? 'PayPal - card or PayPal' : 'card'}):\n${result.url}\n\n${breakdown}${emailed}\n\nMade in 3-4 working days after payment, then 5-7 days delivery by DHL / FedEx (customs delays not included).`,
  )
  await alertOwner({
    accountId,
    kind: 'payment',
    title: `Payment link sent - $${quote.total.toFixed(0)}`,
    message: `${who}\n${breakdown}\n${result.provider.toUpperCase()} ref ${result.reference}\n${result.url}${short ? `\n\n⚠ Not in stock: ${short}` : ''}`,
    priority: 'high',
    click,
  })
}

/** Lines of an order not covered by ready stock, for the owner alert. */
async function stockShortfall(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  order: import('@/lib/sales/pricing').OrderInput,
): Promise<string | null> {
  try {
    const { data } = await db
      .from('product_variants')
      .select('external_key, qty')
      .eq('account_id', accountId)
      .like('external_key', 'hair:%:%')
    if (!data || data.length === 0) return null // stock not tracked yet
    const qtyOf = (product: string, length: number) =>
      Number(data.find((v) => v.external_key === `hair:${product}:${length}`)?.qty ?? 0)
    const missing = stockNeeds(order)
      .map((n) => ({ n, have: qtyOf(n.product, n.length) }))
      .filter(({ n, have }) => have < n.qty)
      .map(({ n, have }) => `${n.product} ${n.length}" need ${n.qty}, have ${have}`)
    return missing.length ? missing.join('; ') : null
  } catch {
    return null
  }
}
