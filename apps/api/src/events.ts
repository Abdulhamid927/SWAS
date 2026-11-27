/* Notifications: things that happened that an admin should know about.
   Written by the server as real events arrive (syncs, reports, duplicates…). */
import type { Queryable } from './db'

export type EventKind = 'sync' | 'registration' | 'duplicate' | 'report' | 'report_resolved' | 'unverified' | 'collector' | 'resident_erased' | 'qr' | 'admin' | 'review'

export async function addEvent(q: Queryable, kind: EventKind, title: string, opts: { detail?: string; link?: string } = {}) {
  await q.query('insert into events (kind, title, detail, link) values ($1, $2, $3, $4)', [kind, title, opts.detail ?? null, opts.link ?? null])
}
