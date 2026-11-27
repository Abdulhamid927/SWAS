/* Admin: the review queue. Possible duplicate households (merge them, or say they're
   different places) and corrections collectors asked for (approve or reject). */
import { Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AdminGuard, adminOf } from '../auth'
import { Db, type Queryable } from '../db'
import { distanceM, parse } from '../lib'
import { KIND_LABEL, applyCorrection, currentTarget, liveHousehold, valueWords, type CorrectionKind } from '../review'

const Id = z.string().uuid()
const Merge = z.object({ keep: z.enum(['existing', 'new']) })
const Approve = z.object({ note: z.string().trim().max(300).optional() })
const Reject = z.object({ note: z.string().trim().min(3, 'say why, so the collector knows').max(300) })

const one = async <T = any>(q: Queryable, sql: string, params: unknown[]) => ((await q.query<T>(sql, params)).rows[0] ?? null) as T | null

/** Side-by-side facts about households, to judge whether two are the same place */
async function households(db: Db, ids: string[]) {
  if (!ids.length) return new Map<string, any>()
  const { rows } = await db.query(
    `select p.id, p.address, p.district, p.lat, p.lng, p.registered_at, p.collection_days, p.access_note, p.removed_at,
            a.name as area_name, c.name as registered_by_name, rc.name as collector_name,
            (select coalesce(json_agg(json_build_object('full_name', r.full_name, 'phone', r.phone, 'erased', r.erased_at is not null) order by r.consent_at), '[]'::json)
               from residents r where r.property_id = p.id) as residents,
            (select coalesce(json_agg(json_build_object('code', b.code, 'size', b.size, 'waste_type', b.waste_type) order by b.created_at), '[]'::json)
               from bins b where b.property_id = p.id and b.retired_at is null) as bins,
            (select count(*)::int from scans s join bins b on b.id = s.bin_id where b.property_id = p.id) as scans,
            (select max(s.scanned_at) from scans s join bins b on b.id = s.bin_id where b.property_id = p.id and s.result <> 'not_collected') as last_collected
       from properties p
       left join areas a on a.id = p.area_id
       left join collectors c on c.id = p.registered_by
       left join collectors rc on rc.id = p.collector_id
      where p.id = any($1::uuid[])`,
    [ids],
  )
  return new Map(rows.map((r: any) => [r.id, r]))
}

@Controller('api/review')
@UseGuards(AdminGuard)
export class ReviewController {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** How many things are waiting (for the menu badge) */
  @Get('counts')
  async counts() {
    const d = await this.db.one<{ n: number }>('select count(*)::int as n from properties where possible_duplicate_of is not null and duplicate_decision is null and removed_at is null')
    const c = await this.db.one<{ n: number }>(`select count(*)::int as n from corrections where status = 'pending'`)
    return { duplicates: d!.n, corrections: c!.n }
  }

  @Get()
  async list() {
    // ---- possible duplicates waiting for a decision
    const flagged = (await this.db.query<{ id: string; possible_duplicate_of: string }>(
      'select id, possible_duplicate_of from properties where possible_duplicate_of is not null and duplicate_decision is null and removed_at is null order by registered_at desc',
    )).rows
    const pairs = await Promise.all(flagged.map(async (f) => ({ id: f.id, other: await liveHousehold(this.db, f.possible_duplicate_of) })))
    const facts = await households(this.db, [...new Set(pairs.flatMap((p) => [p.id, p.other]))])
    const duplicates = pairs
      .map((p) => {
        const n = facts.get(p.id)
        const e = facts.get(p.other)
        if (!n || !e || p.id === p.other) return null
        return { id: p.id, distance_m: Math.round(distanceM([n.lat, n.lng], [e.lat, e.lng])), incoming: n, existing: e, existing_removed: !!e.removed_at }
      })
      .filter(Boolean)

    // ---- corrections, waiting and recently decided
    const rows = (await this.db.query(
      `select c.id, c.kind, c.target_id, c.property_id, c.from_value, c.to_value, c.note, c.created_at, c.status, c.decided_at, c.decision_note,
              col.name as collector_name, col.code as collector_code, c.collector_id, p.address, a.name as decided_by_name
         from corrections c
         join collectors col on col.id = c.collector_id
         left join properties p on p.id = c.property_id
         left join admins a on a.id = c.decided_by
        where c.status = 'pending' or c.decided_at > now() - interval '30 days'
        order by case when c.status = 'pending' then 0 else 1 end, coalesce(c.decided_at, c.created_at) desc
        limit 200`,
    )).rows
    const corrections = await Promise.all(
      rows.map(async (c: any) => {
        const cur = c.status === 'pending' ? await currentTarget(this.db, c.kind, c.target_id) : null
        const scan = c.kind === 'scan_result' ? await this.db.one('select s.scanned_at, s.distance_m, s.reason, s.original_result, s.original_reason, b.code as bin_code from scans s join bins b on b.id = s.bin_id where s.id = $1', [c.target_id]) : null
        const bin = c.kind === 'bin_size' || c.kind === 'waste_type' ? await this.db.one('select code, size, waste_type from bins where id = $1', [c.target_id]) : null
        return {
          ...c,
          label: KIND_LABEL[c.kind as CorrectionKind],
          from_words: valueWords(c.kind, c.from_value),
          to_words: valueWords(c.kind, c.to_value),
          // Pending only: what the record says now (it may have changed since the collector asked)
          current_words: cur ? valueWords(c.kind, cur.value) : null,
          target_gone: c.status === 'pending' && !cur,
          scan,
          bin,
        }
      }),
    )

    // ---- duplicate decisions in the last 30 days
    const decidedDuplicates = (await this.db.query(
      `select p.id, p.address, p.duplicate_decision, p.duplicate_decided_at, p.merged_into, p.removed_at, e.id as other_id, e.address as other_address, e.removed_at as other_removed, e.merged_into as other_merged_into, a.name as decided_by_name
         from properties p left join properties e on e.id = p.possible_duplicate_of left join admins a on a.id = p.duplicate_decided_by
        where p.duplicate_decision is not null and p.duplicate_decided_at > now() - interval '30 days'
        order by p.duplicate_decided_at desc limit 50`,
    )).rows

    return {
      duplicates,
      corrections: corrections.filter((c) => c.status === 'pending'),
      decided: { corrections: corrections.filter((c) => c.status !== 'pending'), duplicates: decidedDuplicates },
    }
  }

  /** Same place: merge the two households into one. Residents, bins, reports and photos move to the one kept. */
  @Post('duplicates/:id/merge')
  @HttpCode(200)
  async merge(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Merge, body)
    const admin = adminOf(req)
    return this.db.tx(async (q) => {
      const f = await one(q, 'select id, possible_duplicate_of, duplicate_decision, removed_at from properties where id = $1 for update', [id])
      if (!f) throw new NotFoundException('Household not found.')
      if (!f.possible_duplicate_of || f.duplicate_decision || f.removed_at) throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
      const otherId = await liveHousehold(q, f.possible_duplicate_of)
      const other = await one(q, 'select id, removed_at from properties where id = $1 for update', [otherId])
      if (!other || other.removed_at || otherId === id) throw new ConflictException('The other household has been removed, so there is nothing to merge with. Choose “Different places” to clear the warning.')
      const keep = b.keep === 'new' ? id : otherId
      const drop = b.keep === 'new' ? otherId : id
      const d = await one(q, 'select collection_days, collector_id, access_note, area_id from properties where id = $1', [drop])
      for (const sql of [
        'update residents set property_id = $1 where property_id = $2',
        'update bins set property_id = $1 where property_id = $2',
        'update reports set property_id = $1 where property_id = $2',
        `update photos set owner_id = $1 where owner_type = 'property' and owner_id = $2`,
        'update corrections set property_id = $1 where property_id = $2',
        'update properties set possible_duplicate_of = $1 where possible_duplicate_of = $2 and id <> $1',
      ])
        await q.query(sql, [keep, drop])
      // Fill in anything the kept household is missing from the other one
      await q.query(
        `update properties set collection_days = case when coalesce(array_length(collection_days, 1), 0) = 0 then $2::smallint[] else collection_days end,
                               collector_id = coalesce(collector_id, $3), access_note = coalesce(access_note, $4), area_id = coalesce(area_id, $5)
          where id = $1`,
        [keep, d.collection_days ?? [], d.collector_id, d.access_note, d.area_id],
      )
      await q.query('update properties set removed_at = now(), merged_into = $1 where id = $2', [keep, drop])
      await q.query(`update properties set duplicate_decision = 'merged', duplicate_decided_at = now(), duplicate_decided_by = $2 where id = $1`, [id, admin.id])
      return { ok: true, kept: keep, removed: drop }
    })
  }

  /** Different places: clear the warning; both households stay as they are */
  @Post('duplicates/:id/separate')
  @HttpCode(200)
  async separate(@Param('id') id: string, @Req() req: Request) {
    parse(Id, id)
    const r = await this.db.one(
      `update properties set duplicate_decision = 'different', duplicate_decided_at = now(), duplicate_decided_by = $2
        where id = $1 and possible_duplicate_of is not null and duplicate_decision is null and removed_at is null returning id`,
      [id, adminOf(req).id],
    )
    if (!r) throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
    return { ok: true }
  }

  /** Approve: the record changes to what the collector asked for */
  @Post('corrections/:id/approve')
  @HttpCode(200)
  async approve(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Approve, body ?? {})
    return this.db.tx(async (q) => {
      const c = await one(q, 'select id, kind, target_id, to_value, note, status from corrections where id = $1 for update', [id])
      if (!c) throw new NotFoundException('Correction not found.')
      if (c.status !== 'pending') throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
      await applyCorrection(q, c)
      await q.query(`update corrections set status = 'approved', decided_at = now(), decided_by = $2, decision_note = $3 where id = $1`, [id, adminOf(req).id, b.note || null])
      return { ok: true }
    })
  }

  /** Reject: nothing changes; the collector sees the reason on their phone */
  @Post('corrections/:id/reject')
  @HttpCode(200)
  async reject(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Reject, body)
    const r = await this.db.one(
      `update corrections set status = 'rejected', decided_at = now(), decided_by = $2, decision_note = $3 where id = $1 and status = 'pending' returning id`,
      [id, adminOf(req).id, b.note],
    )
    if (!r) throw new ConflictException('Someone already decided on this one. Refresh to see the latest.')
    return { ok: true }
  }
}
