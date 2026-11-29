/* Notifications: things that happened that an admin should know about.
   Written by the server as real events arrive (syncs, reports, duplicates…). */
import type { Queryable } from './db'

export type EventKind = 'sync' | 'registration' | 'duplicate' | 'report' | 'report_resolved' | 'unverified' | 'collector' | 'resident_erased' | 'qr' | 'admin' | 'review' | 'signin' | 'signout' | 'resident' | 'resident_report' | 'dispute' | 'website'

/** `read`: show it in the lists without adding to the unread count (for routine things like sign-ins) */
export async function addEvent(q: Queryable, kind: EventKind, title: string, opts: { detail?: string; link?: string; read?: boolean } = {}) {
  await q.query('insert into events (kind, title, detail, link, read_at) values ($1, $2, $3, $4, $5)', [kind, title, opts.detail ?? null, opts.link ?? null, opts.read ? new Date() : null])
}
