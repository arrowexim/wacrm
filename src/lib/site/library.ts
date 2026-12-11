// Theme library: draft themes stored beside the live one. Pure helpers,
// so the API route stays small and the rules are testable.

import { cleanDoc, defaultDoc, newId, type SiteDoc } from './doc'
import type { ThemeId } from './config'

export const MAX_DRAFTS = 8
export interface LibraryTheme {
  id: string
  name: string
  updated_at: string
  doc: SiteDoc
}
const ID = /^t_[a-z0-9]{1,16}$/

export function cleanLibrary(raw: unknown, title?: string): LibraryTheme[] {
  const out: LibraryTheme[] = []
  for (const r of Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !ID.test(r.id)) continue
    const doc = cleanDoc(r.doc, { title })
    out.push({ id: r.id, name: cleanName(r.name) || doc.theme.name, updated_at: typeof r.updated_at === 'string' ? r.updated_at : new Date(0).toISOString(), doc })
    if (out.length >= MAX_DRAFTS) break
  }
  return out
}

export function cleanName(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 60) : ''
}

export function newDraft(doc: SiteDoc, name: string): LibraryTheme {
  const d = { ...doc, theme: { ...doc.theme, name } }
  return { id: newId('t'), name, updated_at: new Date().toISOString(), doc: d }
}

export function freshDraft(preset: ThemeId, title?: string): LibraryTheme {
  const doc = defaultDoc({ title, theme: preset })
  return newDraft(doc, `${doc.theme.name} (draft)`)
}

/** Publish a draft: it becomes live, the live theme goes into the library. */
export function publish(live: SiteDoc, library: LibraryTheme[], id: string): { live: SiteDoc; library: LibraryTheme[] } | null {
  const i = library.findIndex((t) => t.id === id)
  if (i < 0) return null
  const draft = library[i]
  const old = newDraft(live, live.theme.name || 'Previous theme')
  const rest = library.filter((_, j) => j !== i)
  return { live: { ...draft.doc, theme: { ...draft.doc.theme, name: draft.name } }, library: [old, ...rest].slice(0, MAX_DRAFTS) }
}

/** What the Themes page lists: no full documents. */
export function summary(t: { name: string; doc: SiteDoc; updated_at?: string; id?: string }) {
  return { id: t.id ?? 'live', name: t.name, preset: t.doc.theme.preset, schemes: t.doc.theme.schemes.slice(0, 3).map((s) => s[0]), updated_at: t.updated_at ?? null }
}
