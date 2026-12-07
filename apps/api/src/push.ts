/* Alerts on a locked phone (web push) for "Track your collector".
   - "Nearly there": when a collector's phone sends a position within 200 m of a household still waiting today.
   - "Collected": when a collector's sync brings a collected pickup at the household.
   Only households with "Notify me when collected" on, each alert once per household per day.
   The server's push keys are made on first use and kept in the database (app_settings), or read from
   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set. They are never shown or logged. */
import webpush from 'web-push'
import type { Db } from './db'
import { distanceM, localDate, type LatLng } from './lib'
import { NEARLY_M } from './tracking'
import { dueBetween } from './schedule'

const SUBJECT = 'https://swaswaste.com'

let keys: Promise<{ publicKey: string; privateKey: string }> | null = null
/** The push keys: from the environment, else the ones saved in the database, else new ones saved now */
export function pushKeys(db: Db) {
  if (!keys) {
    keys = (async () => {
      if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
      const saved = await db.one<{ value: string }>(`select value from app_settings where key = 'vapid'`)
      if (saved) return JSON.parse(saved.value)
      const made = webpush.generateVAPIDKeys()
      // Two servers starting at once: the first one's keys win
      await db.query(`insert into app_settings (key, value) values ('vapid', $1) on conflict (key) do nothing`, [JSON.stringify(made)])
      return JSON.parse((await db.one<{ value: string }>(`select value from app_settings where key = 'vapid'`))!.value)
    })().catch((e) => {
      keys = null
      throw e
    })
  }
  return keys
}

/** Households within `radius` metres of the collector (pure, for tests) */
export function nearlyHomes<T extends { lat: number; lng: number }>(at: LatLng, homes: T[], radius = NEARLY_M): T[] {
  return homes.filter((h) => distanceM(at, [h.lat, h.lng]) <= radius)
}

const anySubscriptions = async (db: Db) => !!(await db.one('select 1 from push_subscriptions limit 1'))

/** Send one alert to every phone of this household's residents who want it; only once per household, day and kind */
async function alertHousehold(db: Db, propertyId: string, kind: 'nearly' | 'collected', msg: { title: string; body: string }) {
  const date = localDate(Date.now())
  const subs = (
    await db.query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      `select s.id, s.endpoint, s.p256dh, s.auth from push_subscriptions s join resident_accounts a on a.id = s.resident_id
        where a.property_id = $1 and a.status = 'approved' and a.closed_at is null and a.notify_collected`,
      [propertyId],
    )
  ).rows
  if (!subs.length) return
  const first = await db.query(`insert into push_sent (property_id, date, kind) values ($1, $2, $3) on conflict do nothing returning 1`, [propertyId, date, kind])
  if (!first.rows.length) return
  const k = await pushKeys(db)
  const payload = JSON.stringify({ ...msg, tag: 'swas-track', url: '/track' })
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { vapidDetails: { subject: SUBJECT, ...k }, TTL: kind === 'nearly' ? 600 : 3600, urgency: 'high' })
      await db.query('update push_subscriptions set last_ok_at = now() where id = $1', [s.id])
    } catch (e: any) {
      // The phone unsubscribed or the browser forgot it: drop it
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.query('delete from push_subscriptions where id = $1', [s.id])
      else console.error('PUSH FAILED', e?.statusCode ?? '', String(e?.message ?? e).slice(0, 200))
    }
  }
}

const firstName = (name: string) => name.trim().split(/\s+/)[0]

/** After a collector's position: "nearly there" to the waiting households on their round within 200 m */
export async function pushAfterPosition(db: Db, collector: { id: string; name: string }, at: LatLng) {
  if (!(await anySubscriptions(db))) return
  const today = localDate(Date.now())
  const due = (await dueBetween(db, today, today)).filter((r) => r.collector_id === collector.id)
  const waiting = new Map<string, boolean>()
  for (const r of due) waiting.set(r.property_id, (waiting.get(r.property_id) ?? false) || r.status === 'pending')
  const ids = [...waiting].filter(([, w]) => w).map(([id]) => id)
  if (!ids.length) return
  const homes = (await db.query<{ id: string; lat: number; lng: number }>('select id, lat, lng from properties where id = any($1::uuid[]) and lat is not null', [ids])).rows
  for (const h of nearlyHomes(at, homes)) {
    await alertHousehold(db, h.id, 'nearly', { title: `${firstName(collector.name)} is nearly at your house`, body: 'Please put your bin at the gate now.' })
  }
}

/** After a sync: "collected" to each household with a collected pickup among the scans just accepted */
export async function pushAfterScans(db: Db, collector: { name: string; code: string }, scanIds: string[]) {
  if (!scanIds.length || !(await anySubscriptions(db))) return
  const today = localDate(Date.now())
  const rows = (
    await db.query<{ property_id: string; scanned_at: string; distance_m: number | null }>(
      `select b.property_id, s.scanned_at, s.distance_m from scans s join bins b on b.id = s.bin_id
        where s.id = any($1::uuid[]) and s.result <> 'not_collected' order by s.scanned_at`,
      [scanIds],
    )
  ).rows.filter((r) => localDate(r.scanned_at) === today)
  const done = new Map(rows.map((r) => [r.property_id, r]))
  for (const [propertyId, r] of done) {
    const t = new Date(new Date(r.scanned_at).getTime() + 3600_000)
    const time = `${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, '0')}`
    const where = r.distance_m != null ? ` · label scanned ${Math.round(r.distance_m)} m from your gate` : ''
    await alertHousehold(db, propertyId, 'collected', { title: 'Your bin has been collected', body: `${time} by ${firstName(collector.name)} (${collector.code})${where}` })
  }
}

/** Run after the answer has gone back to the phone: an alert must never slow down or break a collector's request */
export function later(what: string, job: Promise<unknown>) {
  job.catch((e) => console.error('PUSH JOB FAILED', what, String(e?.message ?? e).slice(0, 200)))
}
