/* Admin: reports, photos, pilot areas, notifications, and a health check */
import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Post, Put, Query, Res, UseGuards } from '@nestjs/common'
import type { Response } from 'express'
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { AdminGuard } from '../auth'
import { Config } from '../config'
import { Db } from '../db'
import { inPolygon, parse, type LatLng } from '../lib'

const Id = z.string().uuid()
const AreaBody = z.object({
  name: z.string().trim().min(2).max(80),
  // At least a triangle, at most 500 corners, each [lat, lng]
  polygon: z.array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])).min(3).max(500),
})

@Controller('api')
export class MiscController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Config) private readonly cfg: Config,
  ) {}

  /** Is the server up, and which database is it using (no sign-in needed) */
  @Get('health')
  health() {
    return { ok: true, db: this.db.kind, dataset: this.cfg.dataset, time: new Date().toISOString() }
  }

  /* ---------------- reports (collectors log and resolve them in the app; admins watch) ---------------- */
  @Get('reports')
  @UseGuards(AdminGuard)
  async reports(@Query('status') status?: string) {
    const params: unknown[] = []
    const where = status === 'open' || status === 'resolved' ? `where r.status = $${params.push(status)}` : ''
    const { rows } = await this.db.query(
      `select r.*, c.name as collector_name, b.code as bin_code, p.address,
              (select json_agg(json_build_object('id', ph.id, 'type', ph.owner_type) order by ph.taken_at) from photos ph where ph.owner_id = r.id and ph.owner_type in ('report', 'report_after')) as photos
         from reports r join collectors c on c.id = r.collector_id left join bins b on b.id = r.bin_id left join properties p on p.id = coalesce(r.property_id, b.property_id)
         ${where} order by r.reported_at desc`,
      params,
    )
    return { reports: rows }
  }

  @Get('reports/:id')
  @UseGuards(AdminGuard)
  async report(@Param('id') id: string) {
    parse(Id, id)
    const r = await this.db.one(
      `select r.*, c.name as collector_name, b.code as bin_code, p.id as property_id, p.address
         from reports r join collectors c on c.id = r.collector_id left join bins b on b.id = r.bin_id left join properties p on p.id = coalesce(r.property_id, b.property_id)
        where r.id = $1`,
      [id],
    )
    if (!r) throw new NotFoundException()
    const photos = (await this.db.query(`select id, owner_type, taken_at from photos where owner_id = $1 and owner_type in ('report', 'report_after') order by taken_at`, [id])).rows
    return { report: r, photos }
  }

  /* ---------------- photos ---------------- */
  @Get('photos/:id')
  @UseGuards(AdminGuard)
  async photo(@Param('id') id: string, @Res() res: Response) {
    parse(Id, id)
    const p = await this.db.one('select path, mime from photos where id = $1', [id])
    if (!p) throw new NotFoundException()
    res.setHeader('Content-Type', p.mime)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    createReadStream(join(this.cfg.storageDir, p.path))
      .on('error', () => res.status(404).end())
      .pipe(res)
  }

  /* ---------------- pilot areas (drawn on the dashboard map) ---------------- */
  @Get('areas')
  @UseGuards(AdminGuard)
  async areas() {
    const { rows } = await this.db.query(`select a.*, (select count(*)::int from properties p where p.area_id = a.id and p.removed_at is null) as households from areas a order by a.name`)
    return { areas: rows }
  }

  @Post('areas')
  @UseGuards(AdminGuard)
  async createArea(@Body() body: unknown) {
    const b = parse(AreaBody, body)
    const a = await this.db.one('insert into areas (name, polygon) values ($1, $2) returning *', [b.name, JSON.stringify(b.polygon)])
    return { area: a, households: await this.placeHouseholds() }
  }

  @Put('areas/:id')
  @UseGuards(AdminGuard)
  async updateArea(@Param('id') id: string, @Body() body: unknown) {
    parse(Id, id)
    const b = parse(AreaBody, body)
    const a = await this.db.one('update areas set name = $2, polygon = $3, updated_at = now() where id = $1 returning *', [id, b.name, JSON.stringify(b.polygon)])
    if (!a) throw new NotFoundException()
    return { area: a, households: await this.placeHouseholds() }
  }

  @Delete('areas/:id')
  @UseGuards(AdminGuard)
  async deleteArea(@Param('id') id: string) {
    parse(Id, id)
    const a = await this.db.one('delete from areas where id = $1 returning id', [id])
    if (!a) throw new NotFoundException()
    await this.placeHouseholds()
    return { ok: true }
  }

  /** Put every household in the area its GPS falls in (after areas change). Returns how many moved. */
  private async placeHouseholds() {
    const areas = (await this.db.query<{ id: string; polygon: LatLng[] }>('select id, polygon from areas order by created_at')).rows
    const props = (await this.db.query<{ id: string; lat: number; lng: number; area_id: string | null }>('select id, lat, lng, area_id from properties')).rows
    let moved = 0
    for (const p of props) {
      const want = areas.find((a) => inPolygon([p.lat, p.lng], a.polygon))?.id ?? null
      if (want !== p.area_id) {
        await this.db.query('update properties set area_id = $2 where id = $1', [p.id, want])
        moved++
      }
    }
    return { moved }
  }

  /* ---------------- notifications ---------------- */
  @Get('events')
  @UseGuards(AdminGuard)
  async events(@Query('limit') limit?: string) {
    const n = Math.min(Math.max(Number(limit) || 30, 1), 200)
    const { rows } = await this.db.query(`select * from events order by at desc limit ${n}`)
    const unread = (await this.db.one<{ n: number }>('select count(*)::int as n from events where read_at is null'))!.n
    return { events: rows, unread }
  }

  @Post('events/read-all')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async readAll() {
    await this.db.query('update events set read_at = now() where read_at is null')
    return { ok: true }
  }

  @Post('events/:id/read')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async read(@Param('id') id: string) {
    await this.db.query('update events set read_at = coalesce(read_at, now()) where id = $1', [Number(id) || 0])
    return { ok: true }
  }
}
