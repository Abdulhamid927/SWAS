/* Sign-ins and sign-outs: every one goes in the audit log and in Live activity (dashboard, collector app, and later the residents' app) */
import type { Db } from './db'
import { addEvent } from './events'
import { writeAudit } from './audit'

export interface SignedInUser {
  kind: 'admin' | 'collector' | 'resident'
  id: string
  name: string
}

const PLACE: Record<SignedInUser['kind'], string> = { admin: 'the dashboard', collector: 'the app', resident: 'the residents’ dashboard' }
// A resident's sign-in links to their household page (when they have one), not a page of its own
const LINK: Record<'admin' | 'collector', string> = { admin: '/audit', collector: '/collectors' }

/**
 * Record that someone signed in or out.
 * Shows in Live activity and the notifications list, but doesn't add to the unread count
 * (sign-ins happen all day), unless `alert` is set, e.g. a collector's first ever sign-in.
 * Never throws: a problem writing the record must not stop anyone signing in or out.
 */
export async function recordSignIn(db: Db, who: SignedInUser, out: boolean, opts: { detail?: string; alert?: boolean; propertyId?: string | null } = {}) {
  const place = PLACE[who.kind]
  try {
    await writeAudit(db, {
      actorKind: who.kind,
      actorId: who.id,
      // Residents' names never go in the audit log; Live activity (office only) keeps the name
      actorName: who.kind === 'resident' ? 'Resident' : who.name,
      action: `${who.kind}.${out ? 'sign_out' : 'sign_in'}`,
      // Their own heading, so the audit log can list every sign-in and sign-out together
      entity: 'sign_in',
      entityId: who.id,
      summary: out ? `Signed out of ${place}` : `Signed in to ${place}`,
    })
    await addEvent(db, out ? 'signout' : 'signin', `${who.name} ${out ? 'signed out of' : 'signed in to'} ${place}`, { detail: opts.detail, link: who.kind === 'resident' ? (opts.propertyId ? `/households/${opts.propertyId}` : undefined) : LINK[who.kind], read: !opts.alert })
  } catch (e) {
    console.error('Could not record a sign-in or sign-out', e)
  }
}
