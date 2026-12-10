// Products, stock, raw hair lots, orders (quotations + channel orders), invoices.

import { applyMove, MOVE_REASONS, type MoveReason } from '@/lib/inventory';
import { markQuotationPaid } from '@/lib/export/quotations';
import { CARRIERS, cleanTrackingNumber, isCarrier, shippedMessage, trackingUrl } from '@/lib/export/tracking';
import { engineSendText } from '@/lib/flows/meta-send';
import { S, ToolError, bool, check, id, likeTerm, limit, num, oneOf, reqStr, str, type ToolDef } from '../types';
import type { supabaseAdmin } from '@/lib/automations/admin-client';

type AdminDb = ReturnType<typeof supabaseAdmin>;

export const commerceTools: ToolDef[] = [
  {
    name: 'list_products',
    title: 'List products and stock',
    description: 'Products with their options/variants (length, size…), price, stock qty and average cost. low_stock_only=true lists only options at or below their low-stock level or out of stock.',
    readOnly: true,
    inputSchema: S.obj({ query: S.str('Name, SKU or category'), low_stock_only: S.bool('Only low or out-of-stock options'), include_inactive: S.bool('Include hidden products'), limit: S.limit }),
    async handler(a, { db, accountId }) {
      let q = db
        .from('products')
        .select('id, name, sku, category, unit, option_name, price, price_currency, active, page_url, product_variants(id, name, sku, price, qty, avg_cost, low_stock_at)')
        .eq('account_id', accountId)
        .order('name')
        .limit(limit(a, 50, 200));
      const text = str(a, 'query', 100);
      if (text) {
        const t = likeTerm(text);
        q = q.or(`name.ilike.${t},sku.ilike.${t},category.ilike.${t}`);
      }
      if (!bool(a, 'include_inactive')) q = q.eq('active', true);
      const { data, error } = await q;
      check(error, 'list products');
      let rows = (data ?? []) as Array<Record<string, unknown> & { product_variants: Array<{ qty: number; low_stock_at: number | null }> }>;
      if (bool(a, 'low_stock_only')) {
        rows = rows
          .map((p) => ({ ...p, product_variants: p.product_variants.filter((v) => Number(v.qty) <= 0 || (v.low_stock_at != null && Number(v.qty) <= Number(v.low_stock_at))) }))
          .filter((p) => p.product_variants.length > 0);
      }
      return rows;
    },
  },
  {
    name: 'adjust_stock',
    title: 'Add or remove stock',
    description:
      'Change stock for one product option (variant_id from list_products). Positive qty_change adds (purchase/produce/return/count, give unit_cost), negative removes (sale/adjust). Keeps the average cost right.',
    inputSchema: S.obj({
      variant_id: S.id('Product option id'),
      qty_change: S.num('Amount to add (+) or remove (−)'),
      reason: S.enum(MOVE_REASONS, 'Why (default purchase when adding, adjust when removing)'),
      unit_cost: S.num('Cost per unit for additions'),
      note: S.str('Short note'),
    }, ['variant_id', 'qty_change']),
    async handler(a, { db, accountId, userId }) {
      const variantId = id(a, 'variant_id', true);
      const change = num(a, 'qty_change');
      if (!change || Math.abs(change) > 1_000_000) throw new ToolError('Give a non-zero qty_change');
      const reason: MoveReason = oneOf(a, 'reason', MOVE_REASONS) ?? (change > 0 ? 'purchase' : 'adjust');
      const cost = num(a, 'unit_cost') ?? 0;
      if (cost < 0) throw new ToolError('unit_cost cannot be negative');
      const { data: v } = await db.from('product_variants').select('id, qty').eq('account_id', accountId).eq('id', variantId).maybeSingle();
      if (!v) throw new ToolError('Product option not found');
      const used = await applyMove(db as AdminDb, { accountId, variantId, qtyChange: change, unitCost: cost, reason, userId, note: str(a, 'note', 200) ?? 'via Claude' });
      return { variant_id: variantId, qty_before: v.qty, qty_after: Number(v.qty) + change, unit_cost_used: used };
    },
  },
  {
    name: 'list_raw_lots',
    title: 'List raw hair lots',
    description: 'Raw hair purchase lots: supplier, grade, weight, cost (INR), how much is used and the output.',
    readOnly: true,
    inputSchema: S.obj({ limit: S.limit }),
    async handler(a, { db, accountId }) {
      const { data, error } = await db
        .from('raw_lots')
        .select('id, code, purchased_on, supplier, grade, weight_kg, cost_inr, processing_inr_per_piece, used_kg, output_kg, pieces_made, notes')
        .eq('account_id', accountId)
        .order('purchased_on', { ascending: false })
        .limit(limit(a));
      check(error, 'list raw lots');
      return data ?? [];
    },
  },
  {
    name: 'list_orders',
    title: 'List orders and quotations',
    description:
      'Orders. kind=quotations (WhatsApp/website quotes and their payment, shipping, profit) or kind=store (orders synced from Wix/Shopify/Etsy… channels). Newest first.',
    readOnly: true,
    inputSchema: S.obj({
      kind: S.enum(['quotations', 'store'], 'Which orders (default quotations)'),
      status: S.str('Status filter, e.g. sent, paid, cancelled (quotations) or the store status'),
      unshipped_only: S.bool('Paid quotations not yet shipped'),
      limit: S.limit,
    }),
    async handler(a, { db, accountId }) {
      const kind = oneOf(a, 'kind', ['quotations', 'store'] as const) ?? 'quotations';
      const status = str(a, 'status', 40);
      if (kind === 'store') {
        let q = db
          .from('channel_orders')
          .select('id, channel_id, number, status, payment_status, fulfillment_status, currency, total, buyer_name, buyer_email, buyer_phone, country, items, ordered_at, stock_note')
          .eq('account_id', accountId)
          .order('ordered_at', { ascending: false, nullsFirst: false })
          .limit(limit(a));
        if (status) q = q.eq('status', status);
        const { data, error } = await q;
        check(error, 'list store orders');
        return data ?? [];
      }
      let q = db
        .from('quotations')
        .select('id, contact_id, conversation_id, source, status, items, total_usd, goods_usd, shipping, payment_provider, payment_url, paid_at, profit_inr, carrier, tracking_number, shipped_at, delivered_at, created_at, contact:contacts(name, phone)')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(limit(a));
      if (status) q = q.eq('status', status);
      if (bool(a, 'unshipped_only')) q = q.eq('status', 'paid').is('shipped_at', null);
      const { data, error } = await q;
      check(error, 'list quotations');
      return data ?? [];
    },
  },
  {
    name: 'update_quotation',
    title: 'Mark a quotation paid, cancelled or shipped',
    description:
      `action=mark_paid (open quotation paid by bank/cash; deducts stock and records revenue), cancel (open quotation), or ship (paid order: carrier + tracking_number; notify=true also WhatsApps the tracking link to the buyer — ask the user first). Carriers: ${Object.keys(CARRIERS).join(', ')}.`,
    external: true,
    inputSchema: S.obj({
      quotation_id: S.id('Quotation id'),
      action: S.enum(['mark_paid', 'cancel', 'ship'], 'What to do'),
      carrier: S.enum(Object.keys(CARRIERS), 'Courier (ship only)'),
      tracking_number: S.str('Tracking number (ship only)'),
      notify: S.bool('Ship only: send the buyer the tracking link on WhatsApp (default false)'),
    }, ['quotation_id', 'action']),
    async handler(a, { db, accountId, userId }) {
      const qid = id(a, 'quotation_id', true);
      const action = oneOf(a, 'action', ['mark_paid', 'cancel', 'ship'] as const);
      if (action === 'mark_paid') {
        const ok = await markQuotationPaid(db as AdminDb, accountId, qid);
        if (!ok) throw new ToolError('Only an open (sent) quotation can be marked paid.');
        return { ok: true, status: 'paid' };
      }
      if (action === 'cancel') {
        const { data } = await db.from('quotations').update({ status: 'cancelled' }).eq('id', qid).eq('account_id', accountId).eq('status', 'sent').select('id').maybeSingle();
        if (!data) throw new ToolError('Only an open quotation can be cancelled.');
        return { ok: true, status: 'cancelled' };
      }
      const carrier = str(a, 'carrier', 20);
      const number = cleanTrackingNumber(reqStr(a, 'tracking_number', 60));
      if (!isCarrier(carrier) || !number) throw new ToolError('Give a valid carrier and tracking_number');
      const { data: q } = await db
        .from('quotations')
        .update({ carrier, tracking_number: number, shipped_at: new Date().toISOString() })
        .eq('id', qid)
        .eq('account_id', accountId)
        .eq('status', 'paid')
        .select('id, contact_id, conversation_id')
        .maybeSingle();
      if (!q) throw new ToolError('Only a paid order can be marked shipped.');
      let sent = false;
      let sendError: string | null = null;
      if (bool(a, 'notify')) {
        if (q.contact_id && q.conversation_id) {
          try {
            await engineSendText({ accountId, userId, conversationId: q.conversation_id, contactId: q.contact_id, text: shippedMessage(carrier, number) });
            sent = true;
          } catch (e) {
            sendError = e instanceof Error ? e.message : String(e);
          }
        } else sendError = 'No WhatsApp chat for this order';
      }
      return { ok: true, tracking_url: trackingUrl(carrier, number), buyer_notified: sent, notify_error: sendError };
    },
  },
  {
    name: 'list_invoices',
    title: 'List invoices',
    description: 'Proforma and commercial invoices with buyer, totals and payment status.',
    readOnly: true,
    inputSchema: S.obj({
      status: S.enum(['issued', 'paid', 'void'], 'Status'),
      kind: S.enum(['proforma', 'commercial'], 'Invoice type'),
      limit: S.limit,
    }),
    async handler(a, { db, accountId }) {
      let q = db
        .from('invoices')
        .select('id, kind, number, status, issued_on, due_on, currency, buyer_name, buyer_company, buyer_country, buyer_email, buyer_phone, subtotal, discount, shipping, fee, tax, total, paid_at, quotation_id, channel_order_id, contact_id')
        .eq('account_id', accountId)
        .order('issued_on', { ascending: false })
        .limit(limit(a));
      const status = oneOf(a, 'status', ['issued', 'paid', 'void'] as const);
      if (status) q = q.eq('status', status);
      const kind = oneOf(a, 'kind', ['proforma', 'commercial'] as const);
      if (kind) q = q.eq('kind', kind);
      const { data, error } = await q;
      check(error, 'list invoices');
      return data ?? [];
    },
  },
  {
    name: 'set_invoice_status',
    title: 'Mark an invoice paid, void or issued',
    description: 'Change an invoice status.',
    inputSchema: S.obj({ invoice_id: S.id('Invoice id'), status: S.enum(['issued', 'paid', 'void'], 'New status') }, ['invoice_id', 'status']),
    async handler(a, { db, accountId }) {
      const iid = id(a, 'invoice_id', true);
      const status = oneOf(a, 'status', ['issued', 'paid', 'void'] as const)!;
      const now = new Date().toISOString();
      const { data, error } = await db.from('invoices').update({ status, paid_at: status === 'paid' ? now : null, updated_at: now }).eq('account_id', accountId).eq('id', iid).select('id, number, status');
      check(error, 'update the invoice');
      if (!data?.length) throw new ToolError('Invoice not found');
      return data[0];
    },
  },
];
