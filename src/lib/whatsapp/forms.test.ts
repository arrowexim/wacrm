import { describe, expect, it } from 'vitest'
import { answersText, cleanFields, fieldKey, flowJson, formIdFromToken, formToken, parseAnswers, FORM_PRESETS } from './forms'
import { validateInteractivePayload } from './interactive'

describe('WhatsApp forms', () => {
  it('makes safe, unique field names', () => {
    const t = new Set<string>()
    expect(fieldKey('Your name', t)).toBe('your_name')
    expect(fieldKey('Your name', t)).toBe('your_name_2')
    expect(fieldKey('2nd phone', t)).toBe('f_2nd_phone')
    expect(fieldKey('¿Qué?', t)).toBe('que')
  })
  it('checks questions against WhatsApp limits', () => {
    expect(cleanFields([]).problems[0]).toMatch(/at least one/)
    const r = cleanFields([{ label: 'This question label is far too long', type: 'text' }, { label: 'Time', type: 'choice', options: ['Morning'] }])
    expect(r.problems.join(' ')).toMatch(/longer than 20/)
    expect(r.problems.join(' ')).toMatch(/at least 2 choices/)
  })
  it('turns a preset into a one-screen Flow that returns every answer', () => {
    const { fields } = cleanFields(FORM_PRESETS.booking.fields)
    const j = flowJson({ title: 'Book a time', intro: 'Pick a day', fields })
    const screen = j.screens[0]
    expect(screen).toMatchObject({ id: 'FORM', terminal: true, success: true })
    const kids = screen.layout.children as { type: string; name?: string; [k: string]: unknown }[]
    expect(kids.map((k) => k.type)).toEqual(['TextBody', 'TextInput', 'TextInput', 'DatePicker', 'Dropdown', 'TextArea', 'Footer'])
    expect(kids[2]['input-type']).toBe('phone')
    expect(kids[4]['data-source']).toEqual([{ id: 'Morning', title: 'Morning' }, { id: 'Afternoon', title: 'Afternoon' }, { id: 'Evening', title: 'Evening' }])
    const footer = kids.at(-1) as unknown as { 'on-click-action': { name: string; payload: Record<string, string> } }
    expect(footer['on-click-action'].name).toBe('complete')
    expect(footer['on-click-action'].payload).toEqual(Object.fromEntries(fields.map((f) => [f.key, `\${form.${f.key}}`])))
  })
  it('reads answers back and finds the form from the token', () => {
    const id = '0d5f9a2e-1b3c-4d5e-8f90-123456789abc'
    const tok = formToken(id)
    expect(formIdFromToken(tok)).toBe(id)
    expect(formIdFromToken('other')).toBeNull()
    const { token, answers } = parseAnswers(JSON.stringify({ flow_token: tok, your_name: 'Ana', day: '2027-01-05', notes: '' }))
    expect(token).toBe(tok)
    expect(answers).toEqual({ your_name: 'Ana', day: '2027-01-05' })
    expect(answersText(answers)).toBe('📝 Form filled in\nYour name: Ana\nDay: 2027-01-05')
    expect(parseAnswers('not json')).toEqual({ token: null, answers: {} })
  })
  it('a form message needs a published form', () => {
    expect(validateInteractivePayload({ kind: 'form', body: 'Hi', form_id: 'a', flow_id: '123', cta: 'Book now' }).ok).toBe(true)
    expect(validateInteractivePayload({ kind: 'form', body: 'Hi', form_id: 'a', flow_id: '', cta: 'Book now' }).ok).toBe(false)
  })
})
