/* ------------------------------------------------------------------
   The residents' app API. Sign in with an emailed code; the token is
   sent as "Authorization: Bearer <token>" (like the collector app).
------------------------------------------------------------------- */
import { Body, Controller, Get, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AuthService, ResidentGuard, residentOf, tokenFrom } from '../auth'
import { Db } from '../db'
import { parse } from '../lib'
import { recordSignIn } from '../signins'

const Email = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200) })
const Verify = Email.extend({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') })

@Controller('res')
export class ResidentController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @Post('auth/request-code')
  @HttpCode(200)
  async requestCode(@Body() body: unknown) {
    return this.auth.residentRequestCode(parse(Email, body).email)
  }

  @Post('auth/verify')
  @HttpCode(200)
  async verify(@Body() body: unknown) {
    const b = parse(Verify, body)
    return this.auth.residentVerify(b.email, b.code)
  }

  /** Ends this session only. Who it was is known from the guard, before the token is gone. */
  @Post('auth/sign-out')
  @UseGuards(ResidentGuard)
  @HttpCode(200)
  async signOut(@Req() req: Request) {
    const me = residentOf(req)
    await this.auth.endSession(tokenFrom(req)!)
    await recordSignIn(this.db, { kind: 'resident', id: me.id, name: me.name }, true, {})
    return { ok: true }
  }

  /** Who is signed in (filled out in a later task) */
  @Get('me')
  @UseGuards(ResidentGuard)
  async me(@Req() req: Request) {
    return { resident: residentOf(req) }
  }
}
