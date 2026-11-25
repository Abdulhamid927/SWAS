/* Admin: bins and QR label codes */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { AdminGuard } from '../auth'
import { Db } from '../db'
import { addEvent } from '../events'
import { parse } from '../lib'

const Retire = z.object({ reason: z.string().trim().min(3).max(200) })
const Generate = z.object({ count: z.number().int().min(1).max(1000) })
const Printed = z.object({ codes: z.array(z.string().regex(/^QR-\d{4,}$/)).min(1).max(1000) })

@Controller('api')
@UseGuards(AdminGuard)
export class BinsController {
  constructor(@Inject(Db) private readonly db: Db) {}

  @Get('bins')
  async list() {
    const { rows } = await this.db.query(
      `select b.id, b.code, b.waste_type, b.size, b.qr_code, b.lat, b.lng, b.created_at, b.retired_at, b.retired_reason,
              p.id as property_id, p.address, p.area_id, a.name as area_name, p.collection_days,
              (select max(s.scanned_at) from scans s where s.bin_id = b.id and s.result <> 'not_collected') as last_collected
         from bins b join properties p on p.id = b.property_id left join areas a on a.id = p.area_id
        order by b.code`,
    )
    return { bins: rows }
  }

  @Post('bins/:id/retire')
  @HttpCode(200)
  async retire(@Param('id') id: string, @Body() body: unknown) {
    parse(z.string().uuid(), id)
    const b = parse(Retire, body)
    return this.db.tx(async (q) => {
      const bin = (await q.query('update bins set retired_at = now(), retired_reason = $2 where id = $1 and retired_at is null returning code, qr_code', [id, b.reason])).rows[0]
      if (!bin) throw new NotFoundException('Bin not found, or already retired.')
      if (bin.qr_code) await q.query(`update qr_codes set state = 'retired' where code = $1`, [bin.qr_code])
      return { ok: true }
    })
  }

  @Get('qr')
  async qr() {
    const { rows } = await this.db.query(
      `select q.code, q.state, q.created_at, q.printed_count, b.code as bin_code, p.address
         from qr_codes q left join bins b on b.qr_code = q.code left join properties p on p.id = b.property_id order by q.code`,
    )
    return { codes: rows }
  }

  /** Create a batch of new label codes (QR-0001, QR-0002 …) ready to print */
  @Post('qr/generate')
  async generate(@Body() body: unknown) {
    const b = parse(Generate, body)
    const codes = await this.db.tx(async (q) => {
      const out: string[] = []
      for (let i = 0; i < b.count; i++) {
        const n = (await q.query<{ n: string }>(`select nextval('qr_seq') as n`)).rows[0].n
        const code = `QR-${String(n).padStart(4, '0')}`
        await q.query('insert into qr_codes (code) values ($1)', [code])
        out.push(code)
      }
      return out
    })
    await addEvent(this.db, 'qr', `${codes.length} QR codes created`, { detail: `${codes[0]} to ${codes[codes.length - 1]}`, link: '/pilot/qr' })
    return { codes }
  }

  @Post('qr/printed')
  @HttpCode(200)
  async printed(@Body() body: unknown) {
    const b = parse(Printed, body)
    const { rows } = await this.db.query('update qr_codes set printed_count = printed_count + 1 where code = any($1) returning code', [b.codes])
    if (!rows.length) throw new BadRequestException('None of those codes exist.')
    return { updated: rows.length }
  }
}
