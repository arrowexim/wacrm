// Email campaigns, social posts, ads, and a one-call business overview.

import { stockCounts, type StockRow } from '@/lib/inventory/managed';
import { cleanAudience, EMAIL_STATUSES, loadSender, startCampaign } from '@/lib/email/campaigns';
import { cleanMedia, cleanNetworks, NETWORKS, postProblems, publishPost } from '@/lib/social/service';
import { setStatus, type AdCampaign } from '@/lib/ads/service';
import { S, ToolError, bool, check, id, isoDate, limit, oneOf, reqStr, str, strList, type ToolDef } from '../types';
import type { supabaseAdmin } from '@/lib/automations/admin-client';

type AdminDb = ReturnType<typeof supabaseAdmin>;

export const marketingTools: ToolDef[] = [
  {
    name: 'crm_overview',
    title: 'Business overview',
    description: 'Start here: unread chats, new and hot leads, follow-ups and tasks due, open quotations, unshipped paid orders, low stock, unpaid invoices, scheduled posts and live ads.',
    readOnly: true,
    inputSchema: S.obj({}),
    async handler(_a, { db, accountId }) {
      const now = new Date().toISOString();
      const head = (table: string) => db.from(table).select('id', { count: 'exact', head: true }).eq('account_id', accountId);
      const n = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
      const [unreadChats, newLeads, hotLeads, followupsDue, tasksDue, openQuotes, unshipped, unpaidInvoices, scheduledPosts, liveAds, variants] = await Promise.all([
        n(head('conversations').gt('unread_count', 0)),
        n(head('leads').eq('status', 'new')),
        n(head('leads').eq('score', 'hot').not('status', 'in', '(won,lost)')),
        n(head('leads').lte('next_followup_at', now).not('status', 'in', '(won,lost)')),
        n(head('tasks').is('done_at', null).lte('due_at', now)),
        n(head('quotations').eq('status', 'sent')),
        n(head('quotations').eq('status', 'paid').is('shipped_at', null)),
        n(head('invoices').eq('status', 'issued')),
        n(head('social_posts').eq('status', 'scheduled')),
        n(head('ad_campaigns').eq('status', 'active')),
        db.from('product_variants').select('id, qty, low_stock_at').eq('account_id', accountId).limit(5000),
      ]);
      // Made-to-order options (never stocked) are not counted as out of stock.
      const stock = await stockCounts(db, accountId, (variants.data ?? []) as StockRow[]);
      return {
        unread_chats: unreadChats,
        new_leads: newLeads,
        hot_open_leads: hotLeads,
        lead_followups_due: followupsDue,
        tasks_due: tasksDue,
        open_quotations: openQuotes,
        paid_not_shipped: unshipped,
        unpaid_invoices: unpaidInvoices,
        out_of_stock_options: stock.out,
        low_stock_options: stock.low,
        made_to_order_options: stock.madeToOrder,
        scheduled_posts: scheduledPosts,
        live_ad_campaigns: liveAds,
      };
    },
  },
  {
    name: 'list_tags',
    title: 'List contact tags',
    description: 'All contact tags with their ids (email campaign audiences use tag ids).',
    readOnly: true,
    inputSchema: S.obj({}),
    async handler(_a, { db, accountId }) {
      const { data, error } = await db.from('tags').select('id, name, color').eq('account_id', accountId).order('name');
      check(error, 'list tags');
      return data ?? [];
    },
  },
  {
    name: 'list_email_campaigns',
    title: 'List email campaigns',
    description: 'Bulk email campaigns with status and results (sent, opens, clicks, bounces, unsubscribes).',
    readOnly: true,
    inputSchema: S.obj({ limit: S.limit }),
    async handler(a, { db, accountId }) {
      const { data, error } = await db
        .from('email_campaigns')
        .select('id, name, subject, status, audience, total, sent_count, failed_count, bounce_count, complaint_count, open_count, click_count, unsubscribe_count, started_at, finished_at, last_error, created_at')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(limit(a));
      check(error, 'list email campaigns');
      return data ?? [];
    },
  },
  {
    name: 'create_email_campaign',
    title: 'Create an email campaign draft',
    description:
      'Save a bulk email as a DRAFT (nothing is sent). html is the email body; {{name}} and {{company}} are filled per buyer. Audience: contacts with any of tag_ids (empty = everyone with an email) and the given verification statuses (default valid only).',
    inputSchema: S.obj({
      name: S.str('Internal name'),
      subject: S.str('Subject line'),
      html: S.str('Email body HTML'),
      tag_ids: S.list('Tag ids from list_tags'),
      email_statuses: { type: 'array', items: { type: 'string', enum: [...EMAIL_STATUSES] }, description: 'Verification statuses to include (default ["valid"])' },
    }, ['name', 'subject', 'html']),
    async handler(a, { db, accountId, userId }) {
      const audience = cleanAudience({ tag_ids: strList(a, 'tag_ids') ?? [], statuses: strList(a, 'email_statuses') ?? ['valid'] });
      const { data, error } = await db
        .from('email_campaigns')
        .insert({ account_id: accountId, created_by: userId, name: reqStr(a, 'name', 200), subject: reqStr(a, 'subject', 300), html: reqStr(a, 'html', 200_000), audience })
        .select('id')
        .single();
      check(error, 'create the campaign');
      return { campaign_id: data?.id, status: 'draft' };
    },
  },
  {
    name: 'start_email_campaign',
    title: 'Start sending an email campaign',
    description: 'Queue a draft campaign to its whole audience and start sending through Amazon SES. This emails real buyers: confirm the campaign name and audience size with the user first.',
    external: true,
    inputSchema: S.obj({ campaign_id: S.id('Campaign id') }, ['campaign_id']),
    async handler(a, { db, accountId }) {
      if (!(await loadSender(db, accountId))) throw new ToolError('Set up email sending in Settings → Email sending first.');
      try {
        const r = await startCampaign(db, accountId, id(a, 'campaign_id', true));
        return { ok: true, queued: r.queued, note: 'Sending continues in the background via the scheduler.' };
      } catch (err) {
        throw new ToolError((err as Error).message);
      }
    },
  },
  {
    name: 'list_social_posts',
    title: 'List social posts',
    description: 'Social media posts (Facebook, Instagram, Threads, LinkedIn, Pinterest, Google, TikTok, YouTube) with status and per-network results.',
    readOnly: true,
    inputSchema: S.obj({
      status: S.enum(['draft', 'scheduled', 'publishing', 'published', 'partial', 'failed'], 'Status'),
      from: S.str('From date (ISO 8601)'),
      to: S.str('To date (ISO 8601)'),
      limit: S.limit,
    }),
    async handler(a, { db, accountId }) {
      let q = db
        .from('social_posts')
        .select('id, caption, media, networks, status, scheduled_at, published_at, results, source, product_id, created_at')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(limit(a));
      const st = oneOf(a, 'status', ['draft', 'scheduled', 'publishing', 'published', 'partial', 'failed'] as const);
      if (st) q = q.eq('status', st);
      const from = isoDate(a, 'from');
      if (from) q = q.gte('created_at', from);
      const to = isoDate(a, 'to');
      if (to) q = q.lte('created_at', to);
      const { data, error } = await q;
      check(error, 'list posts');
      return data ?? [];
    },
  },
  {
    name: 'create_social_post',
    title: 'Create a social post',
    description:
      'Post to the connected social accounts. when=draft saves only; when=schedule needs scheduled_at; when=now publishes immediately. Instagram/TikTok/YouTube/Pinterest need a public https image or video link. Show the caption to the user and get their OK before now/schedule.',
    external: true,
    inputSchema: S.obj({
      caption: S.str('Post text'),
      networks: { type: 'array', items: { type: 'string', enum: [...NETWORKS] }, description: 'Where to post (default facebook + instagram)' },
      image_urls: S.list('Public https image links'),
      video_url: S.str('Public https video link'),
      when: S.enum(['draft', 'schedule', 'now'], 'Default draft'),
      scheduled_at: S.str('Publish time (ISO 8601) for when=schedule'),
      product_id: S.id('Product the post is about'),
    }, ['caption']),
    async handler(a, { db, accountId, userId }) {
      const caption = reqStr(a, 'caption', 5000);
      const media = cleanMedia([
        ...(strList(a, 'image_urls', 10) ?? []).map((url) => ({ url, type: 'image' })),
        ...(str(a, 'video_url', 1000) ? [{ url: str(a, 'video_url', 1000), type: 'video' }] : []),
      ]);
      let networks = cleanNetworks(strList(a, 'networks') ?? []);
      if (!networks.length) networks = ['facebook', 'instagram'];
      const when = oneOf(a, 'when', ['draft', 'schedule', 'now'] as const) ?? 'draft';
      if (when !== 'draft') {
        const problems = postProblems(caption, media, networks, {});
        if (problems.length) throw new ToolError(problems.join('. '));
      }
      let scheduledAt: string | null = null;
      if (when === 'schedule') {
        scheduledAt = isoDate(a, 'scheduled_at') ?? null;
        if (!scheduledAt || Date.parse(scheduledAt) < Date.now() - 60_000) throw new ToolError('Give a future scheduled_at');
      }
      const { data, error } = await db
        .from('social_posts')
        .insert({
          account_id: accountId,
          caption,
          media,
          networks,
          options: {},
          status: when === 'draft' ? 'draft' : 'scheduled',
          scheduled_at: when === 'now' ? new Date().toISOString() : scheduledAt,
          product_id: id(a, 'product_id') ?? null,
          created_by: userId,
        })
        .select('id')
        .single();
      check(error, 'save the post');
      if (when === 'now') {
        const post = await publishPost(db, data!.id as string);
        return { post_id: post.id, status: post.status, results: post.results };
      }
      return { post_id: data?.id, status: when === 'draft' ? 'draft' : 'scheduled', scheduled_at: scheduledAt };
    },
  },
  {
    name: 'list_ad_campaigns',
    title: 'List ad campaigns',
    description: 'Ad campaigns (Meta, Google, Apple) with budget, targeting, status and latest results.',
    readOnly: true,
    inputSchema: S.obj({ status: S.enum(['draft', 'paused', 'active', 'error', 'ended'], 'Status') }),
    async handler(a, { db, accountId }) {
      let q = db
        .from('ad_campaigns')
        .select('id, network, name, goal, promote, daily_budget, currency, countries, headline, status, stats, stats_at, last_error, created_at')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false });
      const st = oneOf(a, 'status', ['draft', 'paused', 'active', 'error', 'ended'] as const);
      if (st) q = q.eq('status', st);
      const { data, error } = await q;
      check(error, 'list ad campaigns');
      return data ?? [];
    },
  },
  {
    name: 'set_ad_campaign_active',
    title: 'Run or pause an ad campaign',
    description: 'Start (active=true, spends the daily budget) or pause a campaign that is already on Meta. Always confirm with the user before starting.',
    external: true,
    inputSchema: S.obj({ campaign_id: S.id('Ad campaign id'), active: S.bool('true = run, false = pause') }, ['campaign_id', 'active']),
    async handler(a, { db, accountId }) {
      const on = bool(a, 'active');
      if (on === undefined) throw new ToolError("'active' is required");
      const { data: c } = await db.from('ad_campaigns').select('*').eq('account_id', accountId).eq('id', id(a, 'campaign_id', true)).maybeSingle();
      if (!c) throw new ToolError('Campaign not found');
      try {
        await setStatus(db as AdminDb, c as AdCampaign, on);
      } catch (err) {
        throw new ToolError((err as Error).message);
      }
      return { campaign_id: c.id, status: on ? 'active' : 'paused' };
    },
  },
];
