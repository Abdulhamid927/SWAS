/* ------------------------------------------------------------------
   Audit log: who changed what, and when. Append-only and hash-chained.
   - Each entry stores a SHA-256 fingerprint of its own contents plus
     the previous entry's fingerprint. Editing or deleting any entry
     breaks the chain from that point on, and verify() finds it.
   - The database also refuses UPDATE, DELETE and TRUNCATE on the table.
   - Never write residents' names or phone numbers here: erasing a
     resident on request must leave nothing behind.
   - The recorder (AuditInterceptor) logs every successful admin change
     with the record's state before and after. Sign-ins, collector syncs
     and resident-data downloads are recorded where they happen.
------------------------------------------------------------------- */
import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common'
import type { Request } from 'express'
import { from, lastValueFrom, Observable } from 'rxjs'
import type { AdminUser } from './auth'
import { Db, Queryable } from './db'
import { sha256 } from './lib'
import { KIND_LABEL, currentTarget, valueWords } from './review'

export interface AuditEntry {
  actorKind: 'admin' | 'collector' | 'resident' | 'system'
  actorId?: string | null
  actorName: string
  /** Short machine name, e.g. "household.days" */
  action: string
  entity?: string | null
  entityId?: string | null
  /** One plain sentence for people, e.g. "Changed collection days for Plot 12, Sample Street" */
  summary: string
  before?: unknown
  after?: unknown
}

interface Row {
  id: string
  at: Date | string
  actor_kind: string
  actor_id: string | null
  actor_name: string
  action: string
  entity: string | null
  entity_id: string | null
  summary: string
  before: string | null
  after: string | null
  prev_hash: string
  hash: string
}

const GENESIS = '0'.repeat(64)
const iso = (d: Date | string) => new Date(d).toISOString()
/** What the fingerprint covers: every field, in a fixed order */
const fingerprint = (r: Omit<Row, 'id' | 'hash'>) =>
  sha256([r.prev_hash, iso(r.at), r.actor_kind, r.actor_id ?? '', r.actor_name, r.action, r.entity ?? '', r.entity_id ?? '', r.summary, r.before ?? '', r.after ?? ''].join('␞'))

/** before/after are stored as the exact JSON text that was fingerprinted */
const asText = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v))

export async function writeAudit(db: Db, e: AuditEntry) {
  await db.tx(async (q: Queryable) => {
    // One writer at a time, so every entry links to the true previous one
    await q.query('select pg_advisory_xact_lock(7421)')
    const last = (await q.query<{ hash: string }>('select hash from audit_log order by id desc limit 1')).rows[0]
    const r = {
      prev_hash: last?.hash ?? GENESIS,
      // Whole milliseconds, so the stored time reads back exactly as fingerprinted
      at: new Date(Math.floor(Date.now())),
      actor_kind: e.actorKind,
      actor_id: e.actorId ?? null,
      actor_name: e.actorName,
      action: e.action,
      entity: e.entity ?? null,
      entity_id: e.entityId ?? null,
      summary: e.summary.slice(0, 500),
      before: asText(e.before),
      after: asText(e.after),
    }
    await q.query(
      `insert into audit_log (at, actor_kind, actor_id, actor_name, action, entity, entity_id, summary, before, after, prev_hash, hash)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [r.at, r.actor_kind, r.actor_id, r.actor_name, r.action, r.entity, r.entity_id, r.summary, r.before, r.after, r.prev_hash, fingerprint(r)],
    )
  })
}

/** Recompute every fingerprint in order. ok: false names the first entry that doesn't match. */
export async function verifyAudit(db: Db) {
  let prev = GENESIS
  let count = 0
  let lastId = 0
  // Page through so a long log doesn't load at once
  for (;;) {
    const { rows } = await db.query<Row>('select * from audit_log where id > $1 order by id limit 2000', [lastId])
    if (!rows.length) break
    for (const r of rows) {
      if (r.prev_hash !== prev || fingerprint(r) !== r.hash) return { ok: false as const, count, brokenAt: Number(r.id), at: iso(r.at) }
      prev = r.hash
      count++
      lastId = Number(r.id)
    }
  }
  return { ok: true as const, count, checkedAt: new Date().toISOString() }
}

/* ======================= the recorder ======================= */

type Snap = { label: string; state: Record<string, unknown> } | null
interface Rule {
  action: string
  entity: string
  /** The record's state, read before and after the change */
  load?: (db: Db, req: Request) => Promise<Snap>
  summary: (label: string, req: Request, before: Snap, after: Snap) => string
}

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dayList = (d: unknown) => (Array.isArray(d) && d.length ? [...d].sort((x, y) => ((x as number) + 6) % 7 - ((y as number) + 6) % 7).map((x) => days[x as number]).join(', ') : 'no days')
const id = (req: Request) => String(req.params.id ?? '')
const body = (req: Request) => (req.body ?? {}) as Record<string, any>

const household: Rule['load'] = async (db, req) => {
  const p = await db.one(
    'select p.address, p.collection_days, p.collector_id, c.name as collector_name, p.access_note from properties p left join collectors c on c.id = p.collector_id where p.id = $1',
    [id(req)],
  )
  return p && { label: p.address, state: { collection_days: p.collection_days, collector: p.collector_name, access_note: p.access_note } }
}
const collector: Rule['load'] = async (db, req) => {
  const c = await db.one('select c.name, c.code, c.phone, c.email, c.active, c.status, k.name as contractor from collectors c left join contractors k on k.id = c.contractor_id where c.id = $1', [id(req)])
  return c && { label: `${c.name} (${c.code})`, state: { name: c.name, phone: c.phone, email: c.email, active: c.active, status: c.status, contractor: c.contractor ?? 'none' } }
}
const admin: Rule['load'] = async (db, req) => {
  const a = await db.one('select name, username, email, role, active from admins where id = $1', [id(req)])
  return a && { label: `${a.name} (${a.username})`, state: { name: a.name, email: a.email, role: a.role, active: a.active } }
}
const area: Rule['load'] = async (db, req) => {
  const a = await db.one('select name, polygon from areas where id = $1', [id(req)])
  return a && { label: a.name, state: { name: a.name, corners: Array.isArray(a.polygon) ? a.polygon.length : null } }
}
const bin: Rule['load'] = async (db, req) => {
  const b = await db.one('select b.code, b.waste_type, b.size, b.qr_code, b.retired_at, b.retired_reason, p.address from bins b join properties p on p.id = b.property_id where b.id = $1', [id(req)])
  return b && { label: `${b.code} at ${b.address}`, state: { waste_type: b.waste_type, size: b.size, label: b.qr_code ?? 'none', retired: !!b.retired_at, reason: b.retired_reason } }
}
// One QR label (the route's :id is the label code)
const qrLabel: Rule['load'] = async (db, req) => {
  const l = await db.one('select q.code, q.state, b.code as bin_code from qr_codes q left join bins b on b.qr_code = q.code where q.code = $1', [id(req).toUpperCase()])
  return l && { label: l.code, state: { state: l.state, bin: l.bin_code ?? 'none' } }
}
// Labels marked delivered: the households they're at (addresses only), and how many
const delivered: Rule['load'] = async (db, req) => {
  const codes = Array.isArray(body(req).labels) ? body(req).labels.map((l: any) => String(l?.code ?? '').trim().toUpperCase()) : []
  const { rows } = await db.query<{ address: string }>('select distinct p.address from qr_codes q join bins b on b.qr_code = q.code join properties p on p.id = b.property_id where q.code = any($1)', [codes])
  return { label: rows.map((r) => r.address).join(', ').slice(0, 200) || 'unknown', state: { labels: codes.length } }
}
// Bulk round change: who the households go to, and how many
const bulkRound: Rule['load'] = async (db, req) => {
  const who = body(req).collectorId ? await db.one('select name, code from collectors where id = $1', [body(req).collectorId]) : null
  return { label: who ? `${who.name} (${who.code})` : 'nobody', state: { households: Array.isArray(body(req).ids) ? body(req).ids.length : 0 } }
}
// Only whether the person is erased: never their name or phone
const resident: Rule['load'] = async (db, req) => {
  const r = await db.one('select r.erased_at, p.address from residents r join properties p on p.id = r.property_id where r.id = $1', [id(req)])
  return r && { label: `a resident at ${r.address}`, state: { erased: !!r.erased_at } }
}

// One unit (a flat or house under a household): its label and address only, never the person's name
const unit: Rule['load'] = async (db, req) => {
  const u = await db.one('select u.label, u.removed_at, u.erased_at, p.address from units u join properties p on p.id = u.property_id where u.id = $1', [id(req)])
  return u && { label: `unit ${u.label} at ${u.address}`, state: { label: u.label, removed: !!u.removed_at, name_erased: !!u.erased_at } }
}
const placeKind: Rule['load'] = async (db, req) => {
  const p = await db.one('select address, kind, unit from properties where id = $1', [id(req)])
  return p && { label: p.address, state: { kind: p.kind, unit: p.unit } }
}

const contractor: Rule['load'] = async (db, req) => {
  const c = await db.one('select name, contact_name, phone, email, notes, active from contractors where id = $1', [id(req)])
  return c && { label: c.name, state: { name: c.name, contact: c.contact_name, phone: c.phone, email: c.email, notes: c.notes, active: c.active } }
}
// Both households of a possible duplicate: no names or phones, only counts
const duplicate: Rule['load'] = async (db, req) => {
  const p = await db.one(
    `select p.address, p.duplicate_decision, p.removed_at, p.merged_into, e.address as other_address, e.removed_at as other_removed,
            (select count(*)::int from bins b where b.property_id = p.id) as bins, (select count(*)::int from bins b where b.property_id = e.id) as other_bins
       from properties p left join properties e on e.id = p.possible_duplicate_of where p.id = $1`,
    [id(req)],
  )
  return p && { label: `${p.address} and ${p.other_address ?? 'the household next to it'}`, state: { decision: p.duplicate_decision ?? 'waiting', [p.address]: p.removed_at ? 'merged away' : `kept, ${p.bins} bins`, [p.other_address ?? 'other']: p.other_removed ? 'merged away' : `kept, ${p.other_bins} bins` } }
}
const correction: Rule['load'] = async (db, req) => {
  const c = await db.one('select c.kind, c.target_id, c.status, c.from_value, c.to_value, col.name as collector from corrections c join collectors col on col.id = c.collector_id where c.id = $1', [id(req)])
  if (!c) return null
  const cur = await currentTarget(db, c.kind, c.target_id)
  return { label: `${KIND_LABEL[c.kind as keyof typeof KIND_LABEL]} for ${cur?.label ?? 'a removed record'} (asked by ${c.collector})`, state: { status: c.status, value: valueWords(c.kind, cur?.value ?? null), asked_for: valueWords(c.kind, c.to_value) } }
}

// A resident sign-up: only the household's address (never name, email or phone). For approve, `after` also names the new household.
const signup: Rule['load'] = async (db, req) => {
  const a = await db.one(
    `select a.status, a.reject_reason, a.signup->>'address' as address, p.address as household
       from resident_accounts a left join properties p on p.id = a.property_id where a.id = $1`,
    [id(req)],
  )
  return a && { label: `the sign-up for ${a.household ?? a.address ?? 'an address'}`, state: { status: a.status, household: a.household ?? 'none yet', reason: a.reject_reason } }
}

// A report: its kind, the household, and the status. Never the resident's name or what they wrote.
const report: Rule['load'] = async (db, req) => {
  const r = await db.one(
    `select r.kind, r.status, r.dispute_decision, jc.name as job_name, jc.code as job_code, p.address
       from reports r left join bins b on b.id = r.bin_id left join properties p on p.id = coalesce(r.property_id, b.property_id) left join collectors jc on jc.id = r.job_collector_id where r.id = $1`,
    [id(req)],
  )
  return r && { label: `${r.kind} report${r.address ? ` at ${r.address}` : ''}`, state: { status: r.status, decision: r.dispute_decision ?? 'none', job: r.job_name ? `${r.job_name} (${r.job_code})` : 'none' } }
}

/** Every admin change, keyed by "METHOD /route". Routes not listed (marking notifications read) aren't recorded. */
/** "new" in a label field: the server made the label */
const isNew = (v: unknown) => typeof v === 'string' && v.trim().toLowerCase() === 'new'

const RULES: Record<string, Rule> = {
  'PUT /api/households/:id/days': { action: 'household.days', entity: 'household', load: household, summary: (l, _r, b, a) => `Changed collection days for ${l} from ${dayList(b?.state.collection_days)} to ${dayList(a?.state.collection_days)}` },
  'PUT /api/households/:id/round': {
    action: 'household.round',
    entity: 'household',
    load: household,
    summary: (l, _r, b, a) => (b?.state.collector !== a?.state.collector ? `Moved ${l} from ${b?.state.collector ?? 'no round'} to ${a?.state.collector ?? 'no round'}` : `Changed the access note for ${l}`),
  },
  'PUT /api/households/:id/resident-account': { action: 'household.resident_account', entity: 'household', load: household, summary: (l) => `Gave ${l} a resident account, or changed its sign-in email` },
  'POST /api/households/:id/resident-account/instructions': { action: 'household.resident_instructions', entity: 'household', load: household, summary: (l) => `Emailed the resident at ${l} how to sign in` },
  'GET /api/households/:id/export': { action: 'resident.export', entity: 'household', load: household, summary: (l) => `Downloaded the residents’ data for ${l} (data request)` },
  'POST /api/residents/:id/erase': { action: 'resident.erase', entity: 'resident', load: resident, summary: (l, r) => `Erased the details of ${l} on request. Reason: ${String(body(r).reason ?? '').slice(0, 200)}` },
  'POST /api/households/:id/units': { action: 'unit.add', entity: 'household', load: household, summary: (l, r) => `Added unit ${String(body(r).label ?? '').slice(0, 40)} to ${l}` },
  'PATCH /api/units/:id': { action: 'unit.edit', entity: 'unit', load: unit, summary: (l, _r, b, a) => (b && a && b.state.label !== a.state.label ? `Renamed unit ${b.state.label} to ${a.state.label}` : `Changed the details of ${l}`) },
  'DELETE /api/units/:id': { action: 'unit.remove', entity: 'unit', load: unit, summary: (l) => `Removed ${l}` },
  'POST /api/units/:id/erase': { action: 'unit.erase', entity: 'unit', load: unit, summary: (l, r) => `Erased the name on ${l} on request. Reason: ${String(body(r).reason ?? '').slice(0, 200)}` },
  'PUT /api/households/:id/kind': { action: 'household.kind', entity: 'household', load: placeKind, summary: (l, _r, b, a) => `Changed ${l} from ${b?.state.kind} to ${a?.state.kind}` },
  'POST /api/collectors': { action: 'collector.add', entity: 'collector', summary: (_l, r) => `Added collector ${String(body(r).name ?? '')}` },
  'PATCH /api/collectors/:id': { action: 'collector.edit', entity: 'collector', load: collector, summary: (l) => `Edited ${l}` },
  'POST /api/collectors/:id/sign-out': { action: 'collector.sign_out', entity: 'collector', load: collector, summary: (l) => `Signed ${l}’s phone out` },
  'POST /api/collectors/:id/deactivate': { action: 'collector.deactivate', entity: 'collector', load: collector, summary: (l) => `Switched off ${l}` },
  'POST /api/collectors/:id/reactivate': { action: 'collector.reactivate', entity: 'collector', load: collector, summary: (l) => `Switched ${l} back on` },
  'POST /api/collectors/:id/approve': { action: 'collector.approve', entity: 'collector', load: collector, summary: (l) => `Approved ${l}` },
  'POST /api/collectors/:id/decline': { action: 'collector.decline', entity: 'collector', load: collector, summary: (l) => `Declined ${l}’s sign-up` },
  'POST /api/admins': { action: 'admin.invite', entity: 'admin', summary: (_l, r) => `Invited ${String(body(r).name ?? '')} (${String(body(r).username ?? '')}) as ${String(body(r).role ?? '').replace('_', ' ')}` },
  'PATCH /api/admins/:id': {
    action: 'admin.edit',
    entity: 'admin',
    load: admin,
    summary: (l, _r, b, a) => (b?.state.role !== a?.state.role ? `Changed ${l}’s role from ${String(b?.state.role).replace('_', ' ')} to ${String(a?.state.role).replace('_', ' ')}` : `Edited ${l}`),
  },
  'POST /api/admins/:id/deactivate': { action: 'admin.deactivate', entity: 'admin', load: admin, summary: (l) => `Switched off admin ${l}` },
  'POST /api/admins/:id/reactivate': { action: 'admin.reactivate', entity: 'admin', load: admin, summary: (l) => `Switched admin ${l} back on` },
  'POST /api/admins/:id/send-link': { action: 'admin.send_link', entity: 'admin', load: admin, summary: (l) => `Sent ${l} a password link` },
  'POST /api/auth/password': { action: 'admin.password', entity: 'admin', summary: () => 'Changed their own password' },
  'POST /api/areas': { action: 'area.add', entity: 'area', summary: (_l, r) => `Drew a new area: ${String(body(r).name ?? '')}` },
  'PUT /api/areas/:id': { action: 'area.edit', entity: 'area', load: area, summary: (l) => `Changed area ${l}` },
  'DELETE /api/areas/:id': { action: 'area.delete', entity: 'area', load: area, summary: (l) => `Removed area ${l}` },
  'POST /api/bins/:id/retire': { action: 'bin.retire', entity: 'bin', load: bin, summary: (l, r) => `Retired bin ${l}. Reason: ${String(body(r).reason ?? '').slice(0, 200)}` },
  'POST /api/review/duplicates/:id/merge': { action: 'duplicate.merge', entity: 'household', load: duplicate, summary: (l, r) => `Merged ${l} into one household (kept the ${body(r).keep === 'new' ? 'newer' : 'older'} record)` },
  'POST /api/review/duplicates/:id/separate': { action: 'duplicate.separate', entity: 'household', load: duplicate, summary: (l) => `Marked ${l} as different places` },
  'POST /api/review/corrections/:id/approve': { action: 'correction.approve', entity: 'correction', load: correction, summary: (l, _r, b, a) => `Approved a correction: ${l}, ${b?.state.value} → ${a?.state.value}` },
  'POST /api/review/corrections/:id/reject': { action: 'correction.reject', entity: 'correction', load: correction, summary: (l, r) => `Rejected a correction: ${l}. Reason: ${String(body(r).note ?? '').slice(0, 200)}` },
  'POST /api/review/signups/:id/approve': { action: 'resident.approve', entity: 'resident_account', load: signup, summary: (l, _r, _b, a) => `Approved ${l} as a new household at ${a?.state.household ?? 'a new address'}, with labels waiting to print` },
  'POST /api/review/signups/:id/link': { action: 'resident.link', entity: 'resident_account', load: signup, summary: (l, _r, _b, a) => `Linked ${l} to the existing household ${a?.state.household}` },
  'POST /api/review/signups/:id/reject': { action: 'resident.reject', entity: 'resident_account', load: signup, summary: (l, r) => `Rejected ${l}. Reason: ${String(body(r).reason ?? '').slice(0, 200)}` },
  'PUT /api/collectors/:id/contractor': { action: 'collector.contractor', entity: 'collector', load: collector, summary: (l, _r, b, a) => `Moved ${l} from ${b?.state.contractor === 'none' ? 'no contractor' : b?.state.contractor} to ${a?.state.contractor === 'none' ? 'no contractor' : a?.state.contractor}` },
  'POST /api/contractors': { action: 'contractor.add', entity: 'contractor', summary: (_l, r) => `Added contractor ${String(body(r).name ?? '')}` },
  'PATCH /api/contractors/:id': { action: 'contractor.edit', entity: 'contractor', load: contractor, summary: (l) => `Edited contractor ${l}` },
  'POST /api/contractors/:id/deactivate': { action: 'contractor.deactivate', entity: 'contractor', load: contractor, summary: (l) => `Switched off contractor ${l}` },
  'POST /api/contractors/:id/reactivate': { action: 'contractor.reactivate', entity: 'contractor', load: contractor, summary: (l) => `Switched contractor ${l} back on` },
  'POST /api/households': {
    action: 'household.add',
    entity: 'household',
    summary: (_l, r) => {
      const bins: { qrCode?: unknown }[] = Array.isArray(body(r).bins) ? body(r).bins : []
      const n = bins.length
      const made = bins.filter((x) => isNew(x?.qrCode)).length
      return `Added household ${String(body(r).address ?? '').slice(0, 120)} on the dashboard${n ? ` with ${n} bin${n === 1 ? '' : 's'}` : ''}${made ? `; made ${made} new label${made === 1 ? '' : 's'}` : ''}${body(r).resident ? ', with the resident’s agreement' : ''}`
    },
  },
  'POST /api/households/round': {
    action: 'household.round_bulk',
    entity: 'household',
    load: bulkRound,
    summary: (l, _r, b) => (l === 'nobody' ? `Took ${b?.state.households} households off every round` : `Put ${b?.state.households} households on ${l}’s round`),
  },
  'POST /api/bins': {
    action: 'bin.add',
    entity: 'bin',
    summary: (_l, r) => `Added a ${String(body(r).size ?? '')} ${String(body(r).wasteType ?? '').toLowerCase()} bin on the dashboard${isNew(body(r).qrCode) ? ' with a new label' : body(r).qrCode ? ` with label ${String(body(r).qrCode).toUpperCase()}` : ''}`,
  },
  'PATCH /api/bins/:id': { action: 'bin.edit', entity: 'bin', load: bin, summary: (l, _r, b, a) => `Changed bin ${l}: ${b?.state.size} ${b?.state.waste_type} → ${a?.state.size} ${a?.state.waste_type}` },
  'PUT /api/bins/:id/qr': {
    action: 'bin.label',
    entity: 'bin',
    load: bin,
    summary: (l, r, b, a) => `${b?.state.label === 'none' ? `Put label ${a?.state.label} on bin ${l}` : `Replaced label ${b?.state.label} with ${a?.state.label} on bin ${l}`}${isNew(body(r).qrCode) ? ' (new label, waiting to print)' : ''}`,
  },
  'POST /api/qr/:id/retire': { action: 'qr.retire', entity: 'qr', load: qrLabel, summary: (l, r, b) => `Retired label ${l}${b?.state.bin !== 'none' ? ` (it was on bin ${b?.state.bin})` : ''}. Reason: ${String(body(r).reason ?? '').slice(0, 200)}` },
  'POST /api/qr/delivered': {
    action: 'qr.delivered',
    entity: 'qr',
    load: delivered,
    summary: (l, r, b) => {
      const n = Number(b?.state.labels) || 0
      const gate = Array.isArray(body(r).labels) ? body(r).labels.filter((x: any) => x?.placedOn === 'property').length : 0
      return `Marked ${n} label${n === 1 ? '' : 's'} delivered at ${l}${gate ? ` (${gate} on the gate or wall)` : ''}`
    },
  },
  'POST /api/reports/:id/replies': { action: 'report.reply', entity: 'report', load: report, summary: (l) => `Replied to the ${l}` },
  'POST /api/reports/:id/status': { action: 'report.status', entity: 'report', load: report, summary: (l, _r, _b, a) => `Marked the ${l} as ${a?.state.status === 'in_progress' ? 'in progress' : 'open'}` },
  'POST /api/reports/:id/resolve': { action: 'report.resolve', entity: 'report', load: report, summary: (l, r) => `Resolved the ${l}. Note: ${String(body(r).note ?? '').slice(0, 200)}` },
  'POST /api/reports/:id/dispute': {
    action: 'report.dispute',
    entity: 'report',
    load: report,
    summary: (l, r) => `Decided the ${l}: ${body(r).decision === 'not_happened' ? 'the pickup didn’t happen (scan marked not collected)' : 'the pickup is confirmed'}. Note: ${String(body(r).note ?? '').slice(0, 200)}`,
  },
  'POST /api/reports/:id/job': { action: 'report.job', entity: 'report', load: report, summary: (l, _r, _b, a) => `Sent the ${l} to ${a?.state.job} as a job` },
  'POST /api/qr/generate': { action: 'qr.generate', entity: 'qr', summary: (_l, r) => `Made ${Number(body(r).count) || 0} new QR labels` },
  'POST /api/qr/printed': { action: 'qr.printed', entity: 'qr', summary: (_l, r) => `Printed ${Array.isArray(body(r).codes) ? body(r).codes.length : 0} QR labels` },
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(@Inject(Db) private readonly db: Db) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request>()
    const who = (req as any).admin as AdminUser | undefined
    const rule = who ? RULES[`${req.method} ${req.route?.path}`] : undefined
    if (!rule || !who) return next.handle()
    return from(this.run(rule, who, req, next))
  }

  private async run(rule: Rule, who: AdminUser, req: Request, next: CallHandler) {
    const before = rule.load ? await rule.load(this.db, req).catch(() => null) : null
    // Only successful changes are recorded: if the action throws, this throws too and nothing is written
    const result = await lastValueFrom(next.handle(), { defaultValue: undefined })
    const after = rule.load && req.method !== 'GET' && req.method !== 'DELETE' ? await rule.load(this.db, req).catch(() => null) : null
    const newId = (result as any)?.collector?.id ?? (result as any)?.admin?.id ?? (result as any)?.area?.id ?? (result as any)?.contractor?.id ?? (result as any)?.household?.id ?? (result as any)?.bin?.id ?? null
    const label = before?.label ?? after?.label ?? ''
    await writeAudit(this.db, {
      actorKind: 'admin',
      actorId: who.id,
      actorName: who.name,
      action: rule.action,
      entity: rule.entity,
      entityId: req.params.id ? String(req.params.id) : rule.action === 'admin.password' ? who.id : newId,
      summary: rule.summary(label, req, before, after),
      before: before?.state,
      after: after?.state,
    }).catch((e) => console.error('AUDIT LOG WRITE FAILED', rule.action, e))
    return result
  }
}
