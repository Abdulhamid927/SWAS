/* Admin: profile pictures. Everyone signed in to the dashboard can see them all and set their own;
   only a super admin can remove someone else's. */
import { Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { writeAudit } from '../audit'
import { AdminGuard, adminOf } from '../auth'
import { Config } from '../config'
import { Db } from '../db'
import { FACE_KINDS, PictureUpload, faceMap, removeFace, setFace } from '../faces'
import { parse } from '../lib'

const Target = z.object({ kind: z.enum(FACE_KINDS as [string, ...string[]]), id: z.string().uuid() })
const NAME_SQL = { admin: 'select name from admins where id = $1', collector: 'select name from collectors where id = $1', resident: null } as const

@Controller('api')
@UseGuards(AdminGuard)
export class FacesController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Config) private readonly cfg: Config,
  ) {}

  @Get('pictures')
  async pictures() {
    return faceMap(this.db)
  }

  @Post('me/picture')
  @HttpCode(200)
  @UseInterceptors(PictureUpload())
  async setMine(@Req() req: Request, @UploadedFile() file?: Express.Multer.File) {
    return { ok: true, id: await setFace(this.cfg, this.db, 'admin', adminOf(req).id, file) }
  }

  @Delete('me/picture')
  async removeMine(@Req() req: Request) {
    await removeFace(this.cfg, this.db, 'admin', adminOf(req).id)
    return { ok: true }
  }

  @Delete('pictures/:kind/:id')
  async removeOther(@Param() params: unknown, @Req() req: Request) {
    const me = adminOf(req)
    if (me.role !== 'super_admin') throw new ForbiddenException({ code: 'super_admin_only', message: 'Only a super admin can remove someone else’s picture.' })
    const { kind, id } = parse(Target, params)
    const k = kind as (typeof FACE_KINDS)[number]
    const who = NAME_SQL[k] ? (await this.db.one<{ name: string }>(NAME_SQL[k]!, [id]))?.name : null
    if (!(await removeFace(this.cfg, this.db, k, id))) throw new NotFoundException('There is no picture to remove.')
    // Residents' names stay out of the audit log
    await writeAudit(this.db, {
      actorKind: 'admin',
      actorId: me.id,
      actorName: me.name,
      action: 'picture.remove',
      entity: `${k}_picture`,
      entityId: id,
      summary: who ? `Removed the profile picture of ${who}` : `Removed a ${k}’s profile picture`,
    }).catch((e) => console.error('AUDIT LOG WRITE FAILED', 'picture.remove', e))
    return { ok: true }
  }
}
