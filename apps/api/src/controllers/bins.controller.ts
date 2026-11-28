/* Admin: bins and QR label codes.
   - Add a bin to a household, change its size or waste type, retire it
   - Put a label on a bin, or replace a lost or damaged one (the old label is retired for good)
   - Make, print and retire labels, and see one label's whole story */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AdminGuard, adminOf } from '../auth'
import { Db } from '../db'
import { addEvent } from '../events'
import { parse } from '../lib'
import { LabelChoice, makeLabel } from '../labels'
import { NewBin, freeLabel, insertBin } from '../households'
import { QrCode } from '../labels'

const Id = z.string().uuid()
const Retire = z.object({ reason: z.string().trim().min(3).max(200) })
const Generate = z.object({ count: z.number().int().min(1).max(1000) })
const Printed = z.object({ codes: z.array(z.string().regex(/^QR-\d{4,}$/)).min(1).max(1000) })
const AddBin = NewBin.extend({ propertyId: z.string().uuid() })
const EditBin = z.object({ wasteType: z.enum(['General', 'Recyclable', 'Organic']).optional(), size: z.enum(['120 L', '240 L', '1,100 L']).optional() })
const Label = z.object({ qrCode: LabelChoice })
const Delivered = z.object({ labels: z.array(z.object({ code: QrCode, placedOn: z.enum(['bin', 'property']) })).min(1).max(500), deliveredAt: z.string().datetime().optional() })

@Controller('api')
@UseGuards(AdminGuard)
export class BinsController {
  constructor(@Inject(Db) private readonly db: Db) {}

  @Get('bins')
  async list() {
    const { rows } = await this.db.query(
      `select b.id, b.code, b.waste_type, b.size, b.qr_code, b.lat, b.lng, b.created_at, b.retired_at, b.retired_reason, b.gps_locked_at,
              p.id as property_id, p.address, p.area_id, a.name as area_name, p.collection_days,
              (select max(s.scanned_at) from scans s where s.bin_id = b.id and s.result <> 'not_collected') as last_collected
         from bins b join properties p on p.id = b.property_id left join areas a on a.id = p.area_id
        order by b.code`,
    )
    return { bins: rows }
  }

  /** Add a bin to a household that's already registered. It sits at the household's pin until its first scan. */
  @Post('bins')
  async add(@Body() body: unknown, @Req() req: Request) {
    const b = parse(AddBin, body)
    const me = adminOf(req)
    const bin = await this.db.tx(async (q) => {
      const p = (await q.query<{ lat: number; lng: number; address: string }>('select lat, lng, address from properties where id = $1 and removed_at is null', [b.propertyId])).rows[0]
      if (!p) throw new NotFoundException('Household not found.')
      if (b.qrCode && b.qrCode !== 'new') await freeLabel(q, b.qrCode)
      return { ...(await insertBin(q, b.propertyId, b, p.lat, p.lng, me.id)), address: p.address }
    })
    await addEvent(this.db, 'registration', `Bin ${bin.code} added on the dashboard`, { detail: `${bin.address} · by ${me.name}`, link: `/households/${b.propertyId}` })
    return { bin: { id: bin.id, code: bin.code, qr_code: bin.qrCode }, made: bin.made }
  }

  /** Change a bin's size or waste type */
  @Patch('bins/:id')
  async edit(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(EditBin, body)
    if (!b.wasteType && !b.size) throw new BadRequestException('Nothing to change.')
    const bin = await this.db.one(
      'update bins set waste_type = coalesce($2, waste_type), size = coalesce($3, size) where id = $1 and retired_at is null returning id, code, waste_type, size',
      [id, b.wasteType ?? null, b.size ?? null],
    )
    if (!bin) throw new NotFoundException('Bin not found, or retired.')
    return { bin }
  }

  /** Put a label on a bin, or replace its label. A replaced label is retired: it can never go on another bin. */
  @Put('bins/:id/qr')
  async label(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    parse(Id, id)
    const b = parse(Label, body)
    return this.db.tx(async (q) => {
      const bin = (await q.query<{ code: string; qr_code: string | null; retired_at: string | null }>('select code, qr_code, retired_at from bins where id = $1', [id])).rows[0]
      if (!bin) throw new NotFoundException('Bin not found.')
      if (bin.retired_at) throw new BadRequestException('This bin is retired. Add a new bin instead.')
      if (bin.qr_code === b.qrCode) throw new BadRequestException(`${b.qrCode} is already on this bin.`)
      // "new": make a label that waits to be printed and delivered; an existing label is put on there and then
      const made = b.qrCode === 'new'
      if (!made) await freeLabel(q, b.qrCode)
      const code = made ? await makeLabel(q) : b.qrCode
      if (bin.qr_code) {
        await q.query(`update qr_codes set state = 'retired', retired_at = now(), retired_reason = $2 where code = $1`, [bin.qr_code, `Replaced by ${code} on ${bin.code}`])
        await q.query('update bins set replaced_qr_codes = array_append(replaced_qr_codes, $2) where id = $1', [id, bin.qr_code])
      }
      await q.query('update bins set qr_code = $2 where id = $1', [id, code])
      if (made) await q.query(`update qr_codes set state = 'linked', linked_at = now() where code = $1`, [code])
      else await q.query(`update qr_codes set state = 'linked', linked_at = now(), delivered_at = now(), placed_on = 'bin', delivered_by = $2 where code = $1`, [code, adminOf(req).id])
      return { bin: { id, code: bin.code, qr_code: code }, replaced: bin.qr_code, made }
    })
  }

  @Post('bins/:id/retire')
  @HttpCode(200)
  async retire(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(Retire, body)
    return this.db.tx(async (q) => {
      const bin = (await q.query('update bins set retired_at = now(), retired_reason = $2 where id = $1 and retired_at is null returning code, qr_code', [id, b.reason])).rows[0]
      if (!bin) throw new NotFoundException('Bin not found, or already retired.')
      if (bin.qr_code) await q.query(`update qr_codes set state = 'retired', retired_at = now(), retired_reason = $2 where code = $1`, [bin.qr_code, `Bin ${bin.code} retired: ${b.reason}`])
      return { ok: true }
    })
  }

  @Get('qr')
  async qr() {
    const { rows } = await this.db.query(
      `select q.code, q.state, q.created_at, q.printed_count, q.printed_at, q.linked_at, q.retired_at, q.delivered_at, q.placed_on,
              b.id as bin_id, b.code as bin_code, b.waste_type, b.size, b.gps_locked_at, p.id as property_id, p.address, p.district
         from qr_codes q left join bins b on b.qr_code = q.code left join properties p on p.id = b.property_id order by q.code`,
    )
    return { codes: rows }
  }

  /** Households whose labels still have to be printed or delivered: the office's to-do list.
      stage "print" while any of them is unprinted, then "deliver". Oldest registration first. */
  @Get('qr/queue')
  async queue() {
    const { rows } = await this.db.query<{ property_id: string; address: string; district: string | null; area_name: string | null; registered_at: string; code: string; bin_id: string; bin_code: string; waste_type: string; size: string; printed_count: number; printed_at: string | null }>(
      `select p.id as property_id, p.address, p.district, a.name as area_name, p.registered_at,
              q.code, b.id as bin_id, b.code as bin_code, b.waste_type, b.size, q.printed_count, q.printed_at
         from qr_codes q join bins b on b.qr_code = q.code join properties p on p.id = b.property_id left join areas a on a.id = p.area_id
        where q.state = 'linked' and q.delivered_at is null and b.retired_at is null and p.removed_at is null
        order by p.registered_at, p.id, b.code`,
    )
    const out = new Map<string, { id: string; address: string; district: string | null; area_name: string | null; registered_at: string; stage: 'print' | 'deliver'; labels: unknown[] }>()
    for (const r of rows) {
      const h = out.get(r.property_id) ?? { id: r.property_id, address: r.address, district: r.district, area_name: r.area_name, registered_at: r.registered_at, stage: 'deliver' as 'print' | 'deliver', labels: [] }
      h.labels.push({ code: r.code, bin_id: r.bin_id, bin_code: r.bin_code, waste_type: r.waste_type, size: r.size, printed_count: r.printed_count, printed_at: r.printed_at })
      if (!r.printed_count) h.stage = 'print'
      out.set(r.property_id, h)
    }
    return { households: [...out.values()] }
  }

  /** Mark printed labels as delivered (handed over or put up), and where each went. Sending one again changes where it went. */
  @Post('qr/delivered')
  @HttpCode(200)
  async delivered(@Body() body: unknown, @Req() req: Request) {
    const b = parse(Delivered, body)
    const me = adminOf(req)
    const out = await this.db.tx(async (q) => {
      const addresses = new Set<string>()
      for (const l of b.labels) {
        const row = (await q.query<{ state: string; printed_count: number; address: string | null }>('select q.state, q.printed_count, p.address from qr_codes q left join bins b on b.qr_code = q.code left join properties p on p.id = b.property_id where q.code = $1', [l.code])).rows[0]
        if (!row) throw new BadRequestException(`${l.code} isn’t one of our labels.`)
        if (row.state !== 'linked' || !row.address) throw new BadRequestException(`${l.code} isn’t on a bin.`)
        if (!row.printed_count) throw new BadRequestException(`${l.code} hasn’t been printed yet. Print it first.`)
        await q.query('update qr_codes set delivered_at = coalesce($2::timestamptz, now()), placed_on = $3, delivered_by = $4 where code = $1', [l.code, b.deliveredAt ?? null, l.placedOn, me.id])
        addresses.add(row.address)
      }
      return [...addresses]
    })
    const n = b.labels.length
    await addEvent(this.db, 'qr', `${n} label${n === 1 ? '' : 's'} delivered`, { detail: out.join(' · ').slice(0, 300), link: '/qr-codes?view=queue' })
    return { delivered: n }
  }

  /** One label: where it is (or was), and every scan of its bin while it was on it */
  @Get('qr/:id')
  async qrDetail(@Param('id') code: string) {
    const c = parse(QrCode, code)
    const label = await this.db.one(
      'select q.code, q.state, q.created_at, q.printed_count, q.printed_at, q.linked_at, q.retired_at, q.retired_reason, q.delivered_at, q.placed_on, a.name as delivered_by_name from qr_codes q left join admins a on a.id = q.delivered_by where q.code = $1',
      [c],
    )
    if (!label) throw new NotFoundException('No label with that code.')
    const bin = await this.db.one(
      `select b.id, b.code, b.waste_type, b.size, b.qr_code, b.lat, b.lng, b.created_at, b.retired_at, b.gps_locked_at, b.replaced_qr_codes,
              p.id as property_id, p.address, p.lat as property_lat, p.lng as property_lng, col.name as collector_name
         from bins b join properties p on p.id = b.property_id left join collectors col on col.id = p.collector_id
        where b.qr_code = $1 or $1 = any(b.replaced_qr_codes)`,
      [c],
    )
    const onBinNow = !!bin && bin.qr_code === c
    // Scans count for this label only from when it went on the bin until it came off
    const scans = bin
      ? (
          await this.db.query(
            `select s.id, s.scanned_at, s.result, s.distance_m, s.accuracy, s.lat, s.lng, s.reason, col.name as collector_name
               from scans s join collectors col on col.id = s.collector_id
              where s.bin_id = $1 and ($2::timestamptz is null or s.scanned_at >= $2) and ($3::timestamptz is null or s.scanned_at <= $3)
              order by s.scanned_at desc limit 200`,
            [bin.id, label.linked_at, onBinNow ? null : label.retired_at],
          )
        ).rows
      : []
    // Collectors' "wrong label" reports on this bin while the label was on it
    const reports = bin
      ? (
          await this.db.query(
            `select r.id, r.kind, r.status, r.note, r.reported_at, col.name as collector_name
               from reports r left join collectors col on col.id = r.collector_id
              where r.bin_id = $1 and r.kind = 'Wrong label' and ($2::timestamptz is null or r.reported_at >= $2) and ($3::timestamptz is null or r.reported_at <= $3)
              order by r.reported_at desc limit 20`,
            [bin.id, label.linked_at, onBinNow ? null : label.retired_at],
          )
        ).rows
      : []
    return { label, bin, onBinNow, scans, reports }
  }

  /** Create a batch of new label codes (QR-0001, QR-0002 …) ready to print */
  @Post('qr/generate')
  async generate(@Body() body: unknown) {
    const b = parse(Generate, body)
    const codes = await this.db.tx(async (q) => {
      const out: string[] = []
      for (let i = 0; i < b.count; i++) out.push(await makeLabel(q))
      return out
    })
    await addEvent(this.db, 'qr', `${codes.length} QR codes created`, { detail: `${codes[0]} to ${codes[codes.length - 1]}`, link: '/qr-codes' })
    return { codes }
  }

  @Post('qr/printed')
  @HttpCode(200)
  async printed(@Body() body: unknown) {
    const b = parse(Printed, body)
    const { rows } = await this.db.query('update qr_codes set printed_count = printed_count + 1, printed_at = coalesce(printed_at, now()) where code = any($1) returning code', [b.codes])
    if (!rows.length) throw new BadRequestException('None of those codes exist.')
    return { updated: rows.length }
  }

  /** Retire a label for good (lost, damaged, stolen). If it was on a bin, the bin needs a new label. */
  @Post('qr/:id/retire')
  @HttpCode(200)
  async retireLabel(@Param('id') code: string, @Body() body: unknown) {
    const c = parse(QrCode, code)
    const b = parse(Retire, body)
    return this.db.tx(async (q) => {
      const l = (await q.query<{ state: string }>('select state from qr_codes where code = $1', [c])).rows[0]
      if (!l) throw new NotFoundException('No label with that code.')
      if (l.state === 'retired') throw new BadRequestException(`${c} is already retired.`)
      const bin = (await q.query<{ id: string; code: string }>('update bins set qr_code = null, replaced_qr_codes = array_append(replaced_qr_codes, $1) where qr_code = $1 returning id, code', [c])).rows[0]
      await q.query(`update qr_codes set state = 'retired', retired_at = now(), retired_reason = $2 where code = $1`, [c, b.reason])
      return { ok: true, binNeedsLabel: bin ?? null }
    })
  }
}
