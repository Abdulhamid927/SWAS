// Sends the contact form to POST /res/contact and turns the answer into what the page shows.
export type Topic = 'register' | 'missed' | 'bin' | 'other'
export interface ContactForm { name: string; email: string; phone: string; topic: Topic; message: string; website: string }
export type Result = { kind: 'sent' } | { kind: 'field'; field: string; text: string } | { kind: 'error'; text: string }
type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export const OFFLINE = 'We couldn’t send your message. Check your connection and try again.'

export async function sendContact(f: ContactForm, fetchImpl: Fetch = fetch): Promise<Result> {
  const body: Record<string, string> = { name: f.name, email: f.email, topic: f.topic, message: f.message, website: f.website }
  if (f.phone.trim()) body.phone = f.phone
  let r: Response
  try {
    r = await fetchImpl('/res/contact', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })
  } catch {
    return { kind: 'error', text: OFFLINE }
  }
  if (r.ok) return { kind: 'sent' }
  const j = (await r.json().catch(() => null)) as { message?: unknown } | null
  const msg = typeof j?.message === 'string' ? j.message : ''
  if (r.status === 400 && msg) {
    // The API answers "field: what to fix"
    const m = /^([a-z]+): (.+)$/i.exec(msg)
    if (m) return { kind: 'field', field: m[1], text: m[2] }
    return { kind: 'error', text: msg }
  }
  if (r.status === 429 && msg) return { kind: 'error', text: msg }
  return { kind: 'error', text: OFFLINE }
}
