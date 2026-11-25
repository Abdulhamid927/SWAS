/* Dashboard sign-in, sign-out, "who am I" and change password */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { AdminGuard, AuthService, COOKIE, adminOf, tokenFrom } from '../auth'
import { Db } from '../db'
import { hashPassword, parse, verifyPassword } from '../lib'

const Login = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(200), remember: z.boolean().optional() })
const ChangePw = z.object({ current: z.string().min(1), next: z.string().min(10, 'Use at least 10 characters').max(200) })

@Controller('api/auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Db) private readonly db: Db,
  ) {}

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const b = parse(Login, body)
    const r = await this.auth.loginAdmin(b.username, b.password, !!b.remember)
    res.cookie(COOKIE, r.token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: r.maxAgeMs, path: '/' })
    return { admin: r.admin }
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const t = tokenFrom(req)
    if (t) await this.auth.endSession(t)
    res.clearCookie(COOKIE, { path: '/' })
    return { ok: true }
  }

  @Get('me')
  @UseGuards(AdminGuard)
  me(@Req() req: Request) {
    return { admin: adminOf(req) }
  }

  @Post('password')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async changePassword(@Req() req: Request, @Body() body: unknown) {
    const b = parse(ChangePw, body)
    const me = adminOf(req)
    const row = await this.db.one('select password_hash from admins where id = $1', [me.id])
    if (!row || !(await verifyPassword(b.current, row.password_hash))) throw new BadRequestException('Your current password is wrong.')
    if (b.current === b.next) throw new BadRequestException('Choose a different password from the current one.')
    await this.db.query('update admins set password_hash = $1 where id = $2', [await hashPassword(b.next), me.id])
    // Sign out other devices, keep this one
    await this.auth.endAllSessions('admin', me.id, tokenFrom(req))
    return { ok: true }
  }
}
