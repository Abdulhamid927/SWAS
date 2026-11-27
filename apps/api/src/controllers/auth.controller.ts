/* Dashboard sign-in, sign-out, "who am I" and change password */
import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { AdminGuard, AuthService, COOKIE, adminOf, tokenFrom, type AdminUser } from '../auth'
import { Db } from '../db'
import { addEvent } from '../events'
import { writeAudit } from '../audit'
import { recordSignIn } from '../signins'
import { hashPassword, parse, sha256, verifyPassword } from '../lib'

const Login = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(200), remember: z.boolean().optional() })
const ChangePw = z.object({ current: z.string().min(1), next: z.string().min(10, 'Use at least 10 characters').max(200) })
const SetPw = z.object({ token: z.string().min(20).max(200), password: z.string().min(10, 'Use at least 10 characters').max(200) })
const LINK_GONE = 'This link has expired or was already used. Ask a super admin to send a new one.'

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
    let r: Awaited<ReturnType<AuthService['loginAdmin']>>
    try {
      r = await this.auth.loginAdmin(b.username, b.password, !!b.remember)
    } catch (e) {
      // Record failed tries (the username typed, never the password)
      const tried = b.username.trim().toLowerCase().slice(0, 60)
      await writeAudit(this.db, { actorKind: 'system', actorName: 'SWAS', action: 'admin.sign_in_failed', entity: 'admin', summary: `Failed sign-in for username “${tried}”` }).catch(() => {})
      throw e
    }
    await recordSignIn(this.db, { kind: 'admin', id: r.admin.id, name: r.admin.name }, false, { detail: `Username ${r.admin.username}` })
    res.cookie(COOKIE, r.token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: r.maxAgeMs, path: '/' })
    return { admin: r.admin }
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const t = tokenFrom(req)
    // Who it was, before the session is gone (nobody: nothing to record)
    const who = t ? ((await this.auth.resolve(t, 'admin')) as AdminUser | null) : null
    if (t) await this.auth.endSession(t)
    if (who) await recordSignIn(this.db, { kind: 'admin', id: who.id, name: who.name }, true, { detail: `Username ${who.username}` })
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
    if (!row?.password_hash || !(await verifyPassword(b.current, row.password_hash))) throw new BadRequestException('Your current password is wrong.')
    if (b.current === b.next) throw new BadRequestException('Choose a different password from the current one.')
    await this.db.query('update admins set password_hash = $1, password_set_at = now() where id = $2', [await hashPassword(b.next), me.id])
    // Sign out other devices, keep this one
    await this.auth.endAllSessions('admin', me.id, tokenFrom(req))
    return { ok: true }
  }

  /* ---------------- emailed links: a new admin chooses a password, or after a reset ---------------- */
  private async linkRow(token: string) {
    const l = await this.db.one(
      `select l.id, l.purpose, l.expires_at, l.used_at, a.id as admin_id, a.name, a.username, a.active
         from admin_links l join admins a on a.id = l.admin_id where l.token_hash = $1`,
      [sha256(token)],
    )
    if (!l || l.used_at || !l.active || new Date(l.expires_at).getTime() < Date.now()) throw new BadRequestException({ code: 'link_gone', message: LINK_GONE })
    return l
  }

  /** Who the link is for, so the page can greet them (no sign-in needed) */
  @Get('link')
  async link(@Query('token') token?: string) {
    if (!token || token.length < 20 || token.length > 200) throw new BadRequestException({ code: 'link_gone', message: LINK_GONE })
    const l = await this.linkRow(token)
    return { name: l.name, username: l.username, purpose: l.purpose }
  }

  @Post('set-password')
  @HttpCode(200)
  async setPassword(@Body() body: unknown) {
    const b = parse(SetPw, body)
    const l = await this.linkRow(b.token)
    // Use the link up first, so the same link can't be used twice at once
    const used = await this.db.one('update admin_links set used_at = now() where id = $1 and used_at is null returning id', [l.id])
    if (!used) throw new BadRequestException({ code: 'link_gone', message: LINK_GONE })
    await this.db.query('update admins set password_hash = $1, password_set_at = now() where id = $2', [await hashPassword(b.password), l.admin_id])
    await this.auth.endAllSessions('admin', l.admin_id)
    await writeAudit(this.db, { actorKind: 'admin', actorId: l.admin_id, actorName: l.name, action: l.purpose === 'invite' ? 'admin.joined' : 'admin.password_reset', entity: 'admin', entityId: l.admin_id, summary: l.purpose === 'invite' ? 'Chose a password from their invite and joined' : 'Set a new password from a reset link' }).catch(() => {})
    await addEvent(this.db, 'admin', l.purpose === 'invite' ? `${l.name} joined the dashboard` : `${l.name} set a new password`, { detail: `Username ${l.username}`, link: '/team' })
    return { ok: true, username: l.username }
  }
}
