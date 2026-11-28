/* ------------------------------------------------------------------
   The residents' app API. Sign in with an emailed code; the token is
   sent as "Authorization: Bearer <token>" (like the collector app).
------------------------------------------------------------------- */
import { Body, Controller, Get, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AuthService, ResidentGuard, residentOf, tokenFrom } from '../auth'
import { Db } from '../db'
import { NewBin } from '../households'
import { parse } from '../lib'
import { recordSignIn } from '../signins'

const Email = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200) })
const SignUp = Email.extend({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(20),
  address: z.string().trim().min(3).max(200),
  district: z.string().trim().max(100).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(5000).optional(),
  bins: z.array(NewBin.pick({ wasteType: true, size: true })).min(1).max(6),
  accessNote: z.string().trim().max(200).optional(),
  consent: z.literal(true, { message: 'Please agree so the office can use your details' }),
})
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

  /** A resident signs up; the answer is the same as asking for a code (they confirm their email next) */
  @Post('auth/sign-up')
  @HttpCode(200)
  async signUp(@Body() body: unknown) {
    const { consent: _consent, ...b } = parse(SignUp, body)
    return this.auth.residentSignUp(b)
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
    await recordSignIn(this.db, { kind: 'resident', id: me.id, name: me.name }, true, { propertyId: me.propertyId })
    return { ok: true }
  }

  /** Who is signed in (filled out in a later task) */
  @Get('me')
  @UseGuards(ResidentGuard)
  async me(@Req() req: Request) {
    return { resident: residentOf(req) }
  }
}
