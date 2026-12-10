// Contacts, leads and tasks.

import { findOrCreateContact, addContactTags, setContactTags, ContactError } from '@/lib/api/v1/contacts';
import { LEAD_STATUSES, LEAD_SOURCES } from '@/lib/leads';
import { logActivity, type ActivityKind } from '@/lib/leads/workflow';
import {
  S, ToolError, bool, check, id, isoDate, likeTerm, limit, num, oneOf, reqStr, str, strList,
  type ToolDef,
} from '../types';

const CONTACT_COLS = 'id, name, phone, email, company, email_status, created_at, updated_at';
const LEAD_COLS =
  'id, contact_id, name, phone, email, company, country, source, source_detail, status, score, interest, value, currency, notes, request, next_followup_at, last_contacted_at, last_reply_at, ai_next_step, created_at, updated_at';
const ACTIVITY_KINDS = ['note', 'call', 'whatsapp', 'email', 'followup', 'reply', 'task', 'other'] as const;

function tagNames(row: Record<string, unknown>): string[] {
  const ct = (row.contact_tags as Array<{ tags: { name?: string } | null }> | undefined) ?? [];
  return ct.map((t) => t.tags?.name).filter((n): n is string => !!n);
}

export const peopleTools: ToolDef[] = [
  {
    name: 'search_contacts',
    title: 'Search contacts',
    description: 'Find contacts by name, phone, email or company, optionally only those with a tag name. Newest first.',
    readOnly: true,
    inputSchema: S.obj({ query: S.str('Text to look for'), tag: S.str('Tag name, e.g. "wholesale"'), limit: S.limit }),
    async handler(a, { db, accountId }) {
      const q = str(a, 'query', 100);
      const tag = str(a, 'tag', 60);
      let query = db
        .from('contacts')
        .select(`${CONTACT_COLS}, contact_tags${tag ? '!inner' : ''}(tags${tag ? '!inner' : ''}(name))`)
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(limit(a));
      if (q) {
        const t = likeTerm(q);
        query = query.or(`name.ilike.${t},phone.ilike.${t},email.ilike.${t},company.ilike.${t}`);
      }
      if (tag) query = query.ilike('contact_tags.tags.name', tag);
      const { data, error } = await query;
      check(error, 'search contacts');
      return (data ?? []).map((r) => {
        const row = r as Record<string, unknown>;
        const { contact_tags: _ct, ...rest } = row;
        void _ct;
        return { ...rest, tags: tagNames(row) };
      });
    },
  },
  {
    name: 'get_contact',
    title: 'Get contact details',
    description: 'One contact with tags, notes, leads, latest WhatsApp conversation id and open tasks.',
    readOnly: true,
    inputSchema: S.obj({ contact_id: S.id('Contact id') }, ['contact_id']),
    async handler(a, { db, accountId }) {
      const cid = id(a, 'contact_id', true);
      const { data: c, error } = await db
        .from('contacts')
        .select(`${CONTACT_COLS}, contact_tags(tags(name))`)
        .eq('account_id', accountId)
        .eq('id', cid)
        .maybeSingle();
      check(error, 'load the contact');
      if (!c) throw new ToolError('Contact not found');
      const [notes, leads, convs, tasks] = await Promise.all([
        db.from('contact_notes').select('id, note_text, created_at').eq('account_id', accountId).eq('contact_id', cid).order('created_at', { ascending: false }).limit(20),
        db.from('leads').select('id, status, score, interest, value, currency, next_followup_at').eq('account_id', accountId).eq('contact_id', cid).limit(10),
        db.from('conversations').select('id, status, last_message_text, last_message_at, unread_count').eq('account_id', accountId).eq('contact_id', cid).order('last_message_at', { ascending: false }).limit(3),
        db.from('tasks').select('id, title, due_at, priority').eq('account_id', accountId).eq('contact_id', cid).is('done_at', null).limit(10),
      ]);
      const row = c as Record<string, unknown>;
      const { contact_tags: _ct, ...rest } = row;
      void _ct;
      return { ...rest, tags: tagNames(row), notes: notes.data ?? [], leads: leads.data ?? [], conversations: convs.data ?? [], open_tasks: tasks.data ?? [] };
    },
  },
  {
    name: 'save_contact',
    title: 'Create or update a contact',
    description:
      'Without contact_id: finds the contact by phone (international format with +country code) or creates it. With contact_id: updates the given fields. tags are added; set replace_tags=true to make them the full tag list.',
    inputSchema: S.obj({
      contact_id: S.id('Existing contact to update'),
      phone: S.str('Phone with + and country code, e.g. +14155550123'),
      name: S.str('Name'),
      email: S.str('Email'),
      company: S.str('Company'),
      tags: S.list('Tag names'),
      replace_tags: S.bool('Replace all tags instead of adding'),
    }),
    async handler(a, { db, accountId, userId }) {
      let cid = id(a, 'contact_id');
      const fields = { name: str(a, 'name', 200), email: str(a, 'email', 200), company: str(a, 'company', 200) };
      let created = false;
      try {
        if (!cid) {
          const r = await findOrCreateContact(db, accountId, userId, { phone: reqStr(a, 'phone', 40), ...fields });
          cid = r.id;
          created = r.created;
        }
        const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
        if (!created && Object.keys(patch).length) {
          const { data, error } = await db.from('contacts').update({ ...patch, updated_at: new Date().toISOString() }).eq('account_id', accountId).eq('id', cid).select('id');
          check(error, 'update the contact');
          if (!data?.length) throw new ToolError('Contact not found');
        }
        const tags = strList(a, 'tags');
        if (tags) await (bool(a, 'replace_tags') ? setContactTags : addContactTags)(db, accountId, userId, cid, tags);
      } catch (err) {
        if (err instanceof ContactError) throw new ToolError(err.message);
        throw err;
      }
      return { contact_id: cid, created };
    },
  },
  {
    name: 'add_contact_note',
    title: 'Add a note to a contact',
    description: 'Save an internal note on a contact (not sent to the buyer).',
    inputSchema: S.obj({ contact_id: S.id('Contact id'), note: S.str('Note text') }, ['contact_id', 'note']),
    async handler(a, { db, accountId, userId }) {
      const cid = id(a, 'contact_id', true);
      const { data: c } = await db.from('contacts').select('id').eq('account_id', accountId).eq('id', cid).maybeSingle();
      if (!c) throw new ToolError('Contact not found');
      const { data, error } = await db.from('contact_notes').insert({ account_id: accountId, contact_id: cid, user_id: userId, note_text: reqStr(a, 'note', 4000) }).select('id').single();
      check(error, 'save the note');
      return { note_id: data?.id };
    },
  },
  {
    name: 'list_leads',
    title: 'List leads',
    description: 'Sales leads, filtered by status, score, source or text. followups_due=true gives leads whose follow-up date has passed.',
    readOnly: true,
    inputSchema: S.obj({
      status: S.enum(LEAD_STATUSES, 'Lead status'),
      score: S.enum(['hot', 'warm', 'cold'], 'Lead score'),
      source: S.enum(LEAD_SOURCES, 'Where the lead came from'),
      query: S.str('Name, phone, email, company or interest'),
      followups_due: S.bool('Only leads with a follow-up due now'),
      limit: S.limit,
    }),
    async handler(a, { db, accountId }) {
      let q = db.from('leads').select(LEAD_COLS).eq('account_id', accountId).order('updated_at', { ascending: false }).limit(limit(a));
      const status = oneOf(a, 'status', LEAD_STATUSES);
      const score = oneOf(a, 'score', ['hot', 'warm', 'cold'] as const);
      const source = oneOf(a, 'source', LEAD_SOURCES);
      const text = str(a, 'query', 100);
      if (status) q = q.eq('status', status);
      if (score) q = q.eq('score', score);
      if (source) q = q.eq('source', source);
      if (text) {
        const t = likeTerm(text);
        q = q.or(`name.ilike.${t},phone.ilike.${t},email.ilike.${t},company.ilike.${t},interest.ilike.${t}`);
      }
      if (bool(a, 'followups_due')) q = q.lte('next_followup_at', new Date().toISOString()).not('status', 'in', '(won,lost)');
      const { data, error } = await q;
      check(error, 'list leads');
      return data ?? [];
    },
  },
  {
    name: 'get_lead',
    title: 'Get lead details',
    description: 'One lead with its activity history.',
    readOnly: true,
    inputSchema: S.obj({ lead_id: S.id('Lead id') }, ['lead_id']),
    async handler(a, { db, accountId }) {
      const lid = id(a, 'lead_id', true);
      const { data: lead, error } = await db.from('leads').select(`${LEAD_COLS}, ai_reasons, ai_draft`).eq('account_id', accountId).eq('id', lid).maybeSingle();
      check(error, 'load the lead');
      if (!lead) throw new ToolError('Lead not found');
      const { data: acts } = await db.from('lead_activities').select('kind, body, created_at').eq('account_id', accountId).eq('lead_id', lid).order('created_at', { ascending: false }).limit(30);
      return { ...lead, activity: acts ?? [] };
    },
  },
  {
    name: 'save_lead',
    title: 'Create or update a lead',
    description: 'Without lead_id creates a lead (needs a name, phone or email). With lead_id updates the given fields; a status change is logged in the lead history.',
    inputSchema: S.obj({
      lead_id: S.id('Existing lead to update'),
      contact_id: S.id('Link to a contact'),
      name: S.str('Name'),
      phone: S.str('Phone'),
      email: S.str('Email'),
      company: S.str('Company'),
      country: S.str('Country'),
      source: S.enum(LEAD_SOURCES, 'Source (new leads only; default other)'),
      status: S.enum(LEAD_STATUSES, 'Status'),
      score: S.enum(['hot', 'warm', 'cold'], 'Score'),
      interest: S.str('What they want, e.g. "Raw wavy 20-24 inch, 2 kg"'),
      value: S.num('Expected deal value'),
      currency: S.str('Currency code, e.g. USD'),
      notes: S.str('Notes'),
      next_followup_at: S.str('Next follow-up date/time (ISO 8601)'),
    }),
    async handler(a, { db, accountId, userId }) {
      const lid = id(a, 'lead_id');
      const patch: Record<string, unknown> = {};
      for (const k of ['name', 'phone', 'email', 'company', 'country', 'interest', 'notes'] as const) {
        const v = str(a, k, k === 'notes' ? 4000 : 300);
        if (v !== undefined) patch[k] = v;
      }
      const cur = str(a, 'currency', 3);
      if (cur) patch.currency = cur.toUpperCase();
      const value = num(a, 'value');
      if (value !== undefined) patch.value = value;
      const contactId = id(a, 'contact_id');
      if (contactId) patch.contact_id = contactId;
      const status = oneOf(a, 'status', LEAD_STATUSES);
      if (status) patch.status = status;
      const score = oneOf(a, 'score', ['hot', 'warm', 'cold'] as const);
      if (score) patch.score = score;
      const nf = isoDate(a, 'next_followup_at');
      if (nf) patch.next_followup_at = nf;
      const now = new Date().toISOString();

      if (!lid) {
        if (!patch.name && !patch.phone && !patch.email) throw new ToolError('Give a name, phone or email');
        const { data, error } = await db
          .from('leads')
          .insert({ account_id: accountId, created_by: userId, source: oneOf(a, 'source', LEAD_SOURCES) ?? 'other', last_activity_at: now, ...patch })
          .select('id')
          .single();
        check(error, 'create the lead');
        await logActivity(db, { accountId, leadId: data!.id as string, kind: 'created', body: 'Lead added by Claude', userId });
        return { lead_id: data!.id, created: true };
      }
      const { data: before } = await db.from('leads').select('status').eq('account_id', accountId).eq('id', lid).maybeSingle();
      if (!before) throw new ToolError('Lead not found');
      const { error } = await db.from('leads').update({ ...patch, updated_at: now, last_activity_at: now }).eq('account_id', accountId).eq('id', lid);
      check(error, 'update the lead');
      if (status && status !== before.status) {
        await logActivity(db, { accountId, leadId: lid, kind: 'status', body: `Status: ${before.status} → ${status}`, userId });
      }
      return { lead_id: lid, updated: Object.keys(patch) };
    },
  },
  {
    name: 'log_lead_activity',
    title: 'Log lead activity',
    description: 'Record something that happened on a lead (a call, an email sent outside the CRM, a note).',
    inputSchema: S.obj({ lead_id: S.id('Lead id'), kind: S.enum(ACTIVITY_KINDS, 'Kind of activity'), text: S.str('What happened') }, ['lead_id', 'kind', 'text']),
    async handler(a, { db, accountId, userId }) {
      const lid = id(a, 'lead_id', true);
      const { data } = await db.from('leads').select('id').eq('account_id', accountId).eq('id', lid).maybeSingle();
      if (!data) throw new ToolError('Lead not found');
      const kind = oneOf(a, 'kind', ACTIVITY_KINDS) as ActivityKind;
      await logActivity(db, { accountId, leadId: lid, kind, body: reqStr(a, 'text', 4000), userId });
      await db.from('leads').update({ last_activity_at: new Date().toISOString() }).eq('account_id', accountId).eq('id', lid);
      return { ok: true };
    },
  },
  {
    name: 'list_tasks',
    title: 'List tasks',
    description: 'To-do tasks. Open ones by default, soonest due first.',
    readOnly: true,
    inputSchema: S.obj({ include_done: S.bool('Include finished tasks'), due_before: S.str('Only tasks due before this date/time (ISO 8601)'), limit: S.limit }),
    async handler(a, { db, accountId }) {
      let q = db
        .from('tasks')
        .select('id, title, notes, due_at, done_at, priority, contact_id, lead_id, quotation_id, source, created_at')
        .eq('account_id', accountId)
        .order('due_at', { ascending: true, nullsFirst: false })
        .limit(limit(a));
      if (!bool(a, 'include_done')) q = q.is('done_at', null);
      const before = isoDate(a, 'due_before');
      if (before) q = q.lte('due_at', before);
      const { data, error } = await q;
      check(error, 'list tasks');
      return data ?? [];
    },
  },
  {
    name: 'save_task',
    title: 'Create, update or finish a task',
    description: 'Without task_id creates a task (needs a title). With task_id updates it; done=true marks it finished, done=false reopens it.',
    inputSchema: S.obj({
      task_id: S.id('Existing task'),
      title: S.str('Title'),
      notes: S.str('Notes'),
      due_at: S.str('Due date/time (ISO 8601)'),
      priority: S.enum(['low', 'normal', 'high'], 'Priority'),
      contact_id: S.id('Related contact'),
      lead_id: S.id('Related lead'),
      done: S.bool('Mark finished (true) or open (false)'),
    }),
    async handler(a, { db, accountId, userId }) {
      const tid = id(a, 'task_id');
      const patch: Record<string, unknown> = {};
      const title = str(a, 'title', 300);
      if (title) patch.title = title;
      const notes = str(a, 'notes', 4000);
      if (notes !== undefined) patch.notes = notes;
      const due = isoDate(a, 'due_at');
      if (due) patch.due_at = due;
      const pr = oneOf(a, 'priority', ['low', 'normal', 'high'] as const);
      if (pr) patch.priority = pr;
      const cid = id(a, 'contact_id');
      if (cid) patch.contact_id = cid;
      const lid = id(a, 'lead_id');
      if (lid) patch.lead_id = lid;
      const done = bool(a, 'done');
      if (done !== undefined) patch.done_at = done ? new Date().toISOString() : null;
      if (!tid) {
        if (!title) throw new ToolError("'title' is required for a new task");
        const { data, error } = await db.from('tasks').insert({ account_id: accountId, created_by: userId, assigned_to: userId, source: 'manual', priority: 'normal', ...patch }).select('id').single();
        check(error, 'create the task');
        return { task_id: data?.id, created: true };
      }
      const { data, error } = await db.from('tasks').update({ ...patch, updated_at: new Date().toISOString() }).eq('account_id', accountId).eq('id', tid).select('id');
      check(error, 'update the task');
      if (!data?.length) throw new ToolError('Task not found');
      return { task_id: tid, updated: Object.keys(patch) };
    },
  },
];
