// WhatsApp Forms: a form buyers fill in without leaving the chat (Meta
// calls them Flows). OrchidBird keeps the fields, turns them into a
// one-screen Flow, publishes it to the WhatsApp account, sends it from a
// chat, and saves what buyers send back.

import { META_API_BASE } from './meta-api'

export type FieldType = 'text' | 'long' | 'email' | 'phone' | 'number' | 'choice' | 'date'
export interface FormField { key: string; label: string; type: FieldType; required: boolean; options?: string[] }
export type FormKind = 'lead' | 'booking' | 'feedback' | 'order' | 'custom'
export interface FormDef { id: string; name: string; kind: FormKind; title: string; intro: string | null; cta: string; fields: FormField[] }

export const FORM_LIMITS = { fields: 12, label: 20, title: 30, cta: 30, option: 30, options: 20, intro: 300 } as const

export const FIELD_TYPES: [FieldType, string][] = [
  ['text', 'Short answer'], ['long', 'Long answer'], ['email', 'Email'], ['phone', 'Phone'], ['number', 'Number'], ['choice', 'Pick one'], ['date', 'Date'],
]

const f = (label: string, type: FieldType, required = true, options?: string[]): Omit<FormField, 'key'> => ({ label, type, required, ...(options ? { options } : {}) })

export const FORM_PRESETS: Record<Exclude<FormKind, 'custom'>, { name: string; title: string; intro: string; cta: string; fields: Omit<FormField, 'key'>[] }> = {
  lead: { name: 'Get a quote', title: 'Get a quote', intro: 'Tell us what you need and we will send prices.', cta: 'Get a quote', fields: [f('Your name', 'text'), f('Email', 'email'), f('Company', 'text', false), f('What you need', 'long'), f('Quantity', 'number', false)] },
  booking: { name: 'Book a time', title: 'Book a time', intro: 'Pick a day and time that suits you.', cta: 'Book now', fields: [f('Your name', 'text'), f('Phone', 'phone'), f('Day', 'date'), f('Time', 'choice', true, ['Morning', 'Afternoon', 'Evening']), f('Notes', 'long', false)] },
  feedback: { name: 'Feedback', title: 'How did we do?', intro: 'It takes 20 seconds and helps us a lot.', cta: 'Give feedback', fields: [f('Rating', 'choice', true, ['5 - Excellent', '4 - Good', '3 - OK', '2 - Poor', '1 - Bad']), f('What can we do better?', 'long', false)] },
  order: { name: 'Order details', title: 'Your order details', intro: 'So we can ship your order.', cta: 'Add details', fields: [f('Full name', 'text'), f('Street address', 'long'), f('City', 'text'), f('Postcode', 'text'), f('Country', 'text'), f('Phone', 'phone')] },
}

/** A field name Meta accepts (letters, digits, underscore), unique in the form. */
export function fieldKey(label: string, taken: Set<string>): string {
  const base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'field'
  const start = /^[a-z]/.test(base) ? base : `f_${base}`
  let k = start
  for (let i = 2; taken.has(k); i++) k = `${start}_${i}`
  taken.add(k)
  return k
}

export function cleanFields(raw: unknown): { fields: FormField[]; problems: string[] } {
  const problems: string[] = []
  const list = Array.isArray(raw) ? raw.slice(0, FORM_LIMITS.fields + 1) : []
  if (!list.length) problems.push('Add at least one question.')
  if (list.length > FORM_LIMITS.fields) problems.push(`A form can have up to ${FORM_LIMITS.fields} questions.`)
  const taken = new Set<string>()
  const fields: FormField[] = []
  for (const x of list.slice(0, FORM_LIMITS.fields) as Partial<FormField>[]) {
    const label = String(x?.label ?? '').trim()
    if (!label) { problems.push('Every question needs a label.'); continue }
    if (label.length > FORM_LIMITS.label) problems.push(`"${label}" is longer than ${FORM_LIMITS.label} characters (WhatsApp's limit for a question).`)
    const type = FIELD_TYPES.some(([t]) => t === x?.type) ? (x!.type as FieldType) : 'text'
    const field: FormField = { key: fieldKey(label, taken), label: label.slice(0, FORM_LIMITS.label), type, required: x?.required !== false }
    if (type === 'choice') {
      const opts = (Array.isArray(x?.options) ? x!.options : []).map((o) => String(o).trim()).filter(Boolean)
      if (opts.length < 2) problems.push(`"${label}" needs at least 2 choices.`)
      if (opts.length > FORM_LIMITS.options) problems.push(`"${label}" can have up to ${FORM_LIMITS.options} choices.`)
      if (opts.some((o) => o.length > FORM_LIMITS.option)) problems.push(`Choices in "${label}" can be at most ${FORM_LIMITS.option} characters.`)
      field.options = [...new Set(opts)].slice(0, FORM_LIMITS.options).map((o) => o.slice(0, FORM_LIMITS.option))
    }
    fields.push(field)
  }
  return { fields, problems }
}

/** The one-screen Flow JSON for a form. Its answers come back in the completion payload. */
export function flowJson(form: Pick<FormDef, 'title' | 'intro' | 'fields'>, submitLabel = 'Send') {
  const children: Record<string, unknown>[] = []
  if (form.intro) children.push({ type: 'TextBody', text: form.intro.slice(0, FORM_LIMITS.intro) })
  form.fields.forEach((x) => {
    const name = x.key
    if (x.type === 'long') children.push({ type: 'TextArea', name, label: x.label, required: x.required })
    else if (x.type === 'choice') children.push({ type: 'Dropdown', name, label: x.label, required: x.required, 'data-source': (x.options ?? []).map((o) => ({ id: o, title: o })) })
    else if (x.type === 'date') children.push({ type: 'DatePicker', name, label: x.label, required: x.required })
    else children.push({ type: 'TextInput', name, label: x.label, required: x.required, 'input-type': x.type === 'text' ? 'text' : x.type })
  })
  children.push({ type: 'Footer', label: submitLabel, 'on-click-action': { name: 'complete', payload: Object.fromEntries(form.fields.map((x) => [x.key, `\${form.${x.key}}`])) } })
  return {
    version: '7.0',
    screens: [{ id: 'FORM', title: form.title.slice(0, FORM_LIMITS.title), terminal: true, success: true, data: {}, layout: { type: 'SingleColumnLayout', children } }],
  }
}

const CATEGORY: Record<FormKind, string> = { lead: 'LEAD_GENERATION', booking: 'APPOINTMENT_BOOKING', feedback: 'SURVEY', order: 'OTHER', custom: 'OTHER' }

export class FormError extends Error {}

/** Publish a form to the WhatsApp account as a new Flow. Returns its id. */
export async function publishForm(token: string, wabaId: string, form: FormDef): Promise<string> {
  const r = await fetch(`${META_API_BASE}/${wabaId}/flows`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: `${form.name} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`.slice(0, 100),
      categories: [CATEGORY[form.kind] ?? 'OTHER'],
      flow_json: JSON.stringify(flowJson(form)),
      publish: true,
    }),
    cache: 'no-store',
  })
  const j = (await r.json().catch(() => ({}))) as { id?: string; validation_errors?: { error?: string; message?: string }[]; error?: { message?: string; error_user_msg?: string } }
  if (!r.ok || j.error) throw new FormError(`Meta says: ${j.error?.error_user_msg || j.error?.message || `error ${r.status}`}`)
  if (j.validation_errors?.length) throw new FormError(`Meta did not accept the form: ${j.validation_errors.map((e) => e.message || e.error).join('; ')}`.slice(0, 1900))
  if (!j.id) throw new FormError('Meta did not return the form id.')
  return j.id
}

/** Retire an old published Flow after a new version is out. Errors are ignored. */
export async function deprecateFlow(token: string, flowId: string): Promise<void> {
  await fetch(`${META_API_BASE}/${flowId}/deprecate`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined)
}

/** The flow_token sent with a form message: identifies the form when the answers come back. */
export const formToken = (formId: string) => `ob:${formId}:${Math.random().toString(36).slice(2, 10)}`
export function formIdFromToken(token: unknown): string | null {
  const m = typeof token === 'string' ? token.match(/^ob:([0-9a-f-]{36}):/i) : null
  return m ? m[1] : null
}

/** Answers from a completed form (nfm_reply.response_json), without Meta's own keys. */
export function parseAnswers(responseJson: unknown): { token: string | null; answers: Record<string, string> } {
  let o: Record<string, unknown> = {}
  try {
    o = typeof responseJson === 'string' ? JSON.parse(responseJson) : ((responseJson as Record<string, unknown>) ?? {})
  } catch {
    o = {}
  }
  const answers: Record<string, string> = {}
  for (const [k, v] of Object.entries(o)) {
    if (k === 'flow_token') continue
    if (v === null || v === undefined || v === '') continue
    answers[k] = (Array.isArray(v) ? v.join(', ') : String(v)).slice(0, 2000)
  }
  return { token: typeof o.flow_token === 'string' ? o.flow_token : null, answers }
}

const pretty = (k: string) => k.replace(/^f_/, '').replace(/_\d+$/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** How a filled form reads in the chat. */
export function answersText(answers: Record<string, string>, labels?: Map<string, string>): string {
  const lines = Object.entries(answers).map(([k, v]) => `${labels?.get(k) ?? pretty(k)}: ${v}`)
  return `📝 Form filled in\n${lines.join('\n')}`
}
