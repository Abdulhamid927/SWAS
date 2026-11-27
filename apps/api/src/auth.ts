/* ------------------------------------------------------------------
   Sign-in for admins (dashboard) and collectors (app).
   - Passwords are stored as salted scrypt hashes, never as text.
   - A session is a random token; only its SHA-256 is stored, so a
     leaked database can't be used to sign in.
   - The dashboard keeps the token in an httpOnly cookie; the collector
     app sends it as "Authorization: Bearer <token>".
   - 5 wrong passwords for one username lock it for 30 seconds.
   - Collectors have no password: they sign in with a 6-digit code
     emailed to them. They are added by an admin, or sign up in the app
     and wait until an admin approves them.
------------------------------------------------------------------- */
import { BadRequestException, CanActivate, ConflictException, ExecutionContext, ForbiddenException, HttpException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common'
import type { Request } from 'express'
import { randomInt } from 'node:crypto'
import { Db } from './db'
import { addEvent } from './events'
import { recordSignIn } from './signins'
import { newToken, sha256, verifyPassword } from './lib'
import { Mailer, codeEmail } from './mailer'

export const COOKIE = 'swas_session'
const DAY = 24 * 3600_000

/** super_admin: everything, including the admin team. operations: day-to-day work. viewer: look and download only. */
export type AdminRole = 'super_admin' | 'operations' | 'viewer'
export const ROLES: AdminRole[] = ['super_admin', 'operations', 'viewer']
export interface AdminUser {
  id: string
  username: string
  name: string
  role: AdminRole
}
export interface CollectorUser {
  id: string
  code: string
  name: string
  email: string
}

/* Sign-in codes */
export const CODE_MINUTES = 10
export const RESEND_SECONDS = 60
const CODE_TRIES = 5
const CODES_PER_HOUR = 6
const codeHash = (collectorId: string, code: string) => sha256(`${collectorId}:${code}`)
const NOT_ON_TEAM = 'No SWAS account uses this email yet. Create an account, or ask your admin to add you.'
const PENDING = 'Your email is confirmed. An admin needs to approve your account before you can sign in. We’ll email you when it’s ready.'

/* Wrong-password lock, kept in memory (resets if the server restarts) */
const failures = new Map<string, { n: number; until: number }>()
function checkLock(key: string) {
  const f = failures.get(key)
  if (f && f.until > Date.now()) throw new HttpException(`Too many wrong tries. Try again in ${Math.ceil((f.until - Date.now()) / 1000)} seconds.`, 429)
}
function recordFailure(key: string) {
  const f = failures.get(key) ?? { n: 0, until: 0 }
  f.n++
  if (f.n >= 5) {
    f.n = 0
    f.until = Date.now() + 30_000
  }
  failures.set(key, f)
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  async loginAdmin(username: string, password: string, remember: boolean) {
    const key = `admin:${username.trim().toLowerCase()}`
    checkLock(key)
    const a = await this.db.one('select id, username, name, role, password_hash, active from admins where lower(username) = $1', [username.trim().toLowerCase()])
    // Same message whether the username or the password is wrong
    // An invited admin who hasn't set a password yet can't sign in either
    if (!a || !a.active || !a.password_hash || !(await verifyPassword(password, a.password_hash))) {
      recordFailure(key)
      throw new UnauthorizedException('Wrong username or password.')
    }
    failures.delete(key)
    const days = remember ? 7 : 0.5
    const token = await this.createSession('admin', a.id, days)
    await this.db.query('update admins set last_active_at = now() where id = $1', [a.id])
    return { token, maxAgeMs: remember ? days * DAY : undefined, admin: { id: a.id, username: a.username, name: a.name, role: a.role } as AdminUser }
  }

  /** Email a sign-in code to a collector (or a confirm-your-email code to someone who just signed up) */
  async requestCode(email: string) {
    const c = await this.db.one('select id, name, email, active, status, email_verified_at from collectors where lower(email) = $1', [email.trim().toLowerCase()])
    if (!c) throw new NotFoundException({ code: 'not_on_team', message: NOT_ON_TEAM })
    this.checkStatus(c)
    return this.sendCode(c, c.status === 'pending' ? 'verify' : 'sign-in')
  }

  /** A collector creates their own account. It waits for an admin to approve it, after they confirm their email. */
  async signUp(b: { name: string; phone: string; email: string }) {
    const email = b.email.trim().toLowerCase()
    const c = await this.db.one('select id, name, email, active, status, email_verified_at from collectors where lower(email) = $1', [email])
    if (c?.status === 'approved') throw new ConflictException({ code: 'exists', message: 'This email already has an account. Sign in instead.' })
    if (c) {
      this.checkStatus(c)
      // Signed up before but never confirmed the email: take the new details and send a fresh code
      const u = await this.db.one('update collectors set name = $2, phone = $3 where id = $1 returning id, name, email, status', [c.id, b.name, b.phone])
      return this.sendCode(u, 'verify')
    }
    const n = await this.db.one(
      `insert into collectors (name, phone, email, must_change_password, active, status, self_signup) values ($1, $2, $3, false, false, 'pending', true) returning id, name, email, status`,
      [b.name, b.phone, email],
    )
    return this.sendCode(n, 'verify')
  }

  /** Stops sign-in for accounts that are waiting, declined or switched off, with a clear reason */
  private checkStatus(c: { status: string; active: boolean; email_verified_at: string | null }) {
    if (c.status === 'declined') throw new UnauthorizedException({ code: 'declined', message: 'Your sign-up wasn’t approved. Ask your admin if you think this is a mistake.' })
    if (c.status === 'pending' && c.email_verified_at) throw new UnauthorizedException({ code: 'pending', message: PENDING })
    if (c.status === 'approved' && !c.active) throw new UnauthorizedException({ code: 'switched_off', message: 'Your account is switched off. Ask your admin.' })
  }

  private async sendCode(c: { id: string; name: string; email: string }, purpose: 'sign-in' | 'verify') {
    const last = await this.db.one<{ created_at: string | null; n: number }>(
      `select max(created_at) as created_at, count(*)::int as n from login_codes where collector_id = $1 and created_at > now() - interval '1 hour'`,
      [c.id],
    )
    const wait = last?.created_at ? Math.ceil(RESEND_SECONDS - (Date.now() - new Date(last.created_at).getTime()) / 1000) : 0
    if (wait > 0) throw new HttpException({ code: 'wait', message: `Wait ${wait} seconds before asking for another code.`, retryAfter: wait }, 429)
    if ((last?.n ?? 0) >= CODES_PER_HOUR) throw new HttpException({ code: 'too_many', message: 'Too many codes asked for. Try again in an hour, or ask your admin.' }, 429)
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    // Only the newest code works
    await this.db.query('update login_codes set used_at = now() where collector_id = $1 and used_at is null', [c.id])
    await this.db.query('insert into login_codes (collector_id, code_hash, expires_at) values ($1, $2, $3)', [c.id, codeHash(c.id, code), new Date(Date.now() + CODE_MINUTES * 60_000)])
    await this.mailer.send(codeEmail(c.email, c.name, code, CODE_MINUTES, purpose))
    return { sentTo: c.email as string, resendInSeconds: RESEND_SECONDS, expiresInMinutes: CODE_MINUTES, purpose }
  }

  /**
   * Check the code. An approved collector is signed in for 30 days so the app keeps working offline.
   * Someone who just signed up only confirms their email here; they get { pending: true } and no sign-in until an admin approves them.
   */
  async verifyCode(email: string, code: string) {
    const c = await this.db.one('select id, code, name, email, active, status, email_verified_at, first_signed_in_at from collectors where lower(email) = $1', [email.trim().toLowerCase()])
    if (!c) throw new UnauthorizedException({ code: 'not_on_team', message: NOT_ON_TEAM })
    this.checkStatus(c)
    const row = await this.db.one('select id, code_hash, expires_at, attempts from login_codes where collector_id = $1 and used_at is null order by created_at desc limit 1', [c.id])
    if (!row || new Date(row.expires_at).getTime() < Date.now()) throw new BadRequestException({ code: 'expired', message: 'This code has expired. Send a new one.' })
    if (row.attempts >= CODE_TRIES) throw new HttpException({ code: 'locked', message: 'Too many wrong tries. Send a new code.' }, 429)
    if (codeHash(c.id, code) !== row.code_hash) {
      await this.db.query('update login_codes set attempts = attempts + 1 where id = $1', [row.id])
      const left = CODE_TRIES - row.attempts - 1
      throw new BadRequestException({ code: 'wrong', message: left > 0 ? `That code isn’t right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code isn’t right. Send a new code.' })
    }
    await this.db.query('update login_codes set used_at = now() where id = $1', [row.id])
    if (c.status === 'pending') {
      await this.db.query('update collectors set email_verified_at = now() where id = $1', [c.id])
      await addEvent(this.db, 'collector', 'New collector waiting for approval', { detail: `${c.name} · ${c.email}`, link: '/collectors' })
      return { pending: true as const, name: c.name as string, message: PENDING }
    }
    await this.db.query('update collectors set email_verified_at = coalesce(email_verified_at, now()), first_signed_in_at = coalesce(first_signed_in_at, now()), last_seen_at = now() where id = $1', [c.id])
    const token = await this.createSession('collector', c.id, 30)
    // A first ever sign-in also rings the bell, so the office knows a new collector is out
    await recordSignIn(this.db, { kind: 'collector', id: c.id, name: c.name }, false, { detail: c.first_signed_in_at ? c.code : `${c.code} · first sign-in`, alert: !c.first_signed_in_at })
    return { token, collector: { id: c.id, code: c.code, name: c.name, email: c.email } as CollectorUser }
  }

  async createSession(kind: 'admin' | 'collector', userId: string, days: number) {
    const token = newToken()
    await this.db.query('insert into sessions (token_hash, kind, user_id, expires_at) values ($1, $2, $3, $4)', [sha256(token), kind, userId, new Date(Date.now() + days * DAY)])
    return token
  }

  async endSession(token: string) {
    await this.db.query('delete from sessions where token_hash = $1', [sha256(token)])
  }

  /** Sign someone out everywhere (password change, deactivation) */
  async endAllSessions(kind: 'admin' | 'collector', userId: string, exceptToken?: string) {
    await this.db.query('delete from sessions where kind = $1 and user_id = $2 and token_hash <> $3', [kind, userId, exceptToken ? sha256(exceptToken) : ''])
  }

  async resolve(token: string, kind: 'admin' | 'collector') {
    const s = await this.db.one('select user_id, expires_at from sessions where token_hash = $1 and kind = $2', [sha256(token), kind])
    if (!s || new Date(s.expires_at).getTime() < Date.now()) return null
    if (kind === 'admin') return this.db.one<AdminUser>('select id, username, name, role from admins where id = $1 and active', [s.user_id])
    return this.db.one<CollectorUser>('select id, code, name, email from collectors where id = $1 and active', [s.user_id])
  }
}

export function tokenFrom(req: Request) {
  const h = req.headers.authorization
  if (h?.startsWith('Bearer ')) return h.slice(7)
  return (req as any).cookies?.[COOKIE] as string | undefined
}

const VIEWER_MAY = [/^\/api\/auth\/password$/, /^\/api\/events\/read-all$/, /^\/api\/events\/\d+\/read$/]

/* Guards: put on a controller to require a signed-in admin or collector */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>()
    const token = tokenFrom(req)
    const admin = token ? await this.auth.resolve(token, 'admin') : null
    if (!admin) throw new UnauthorizedException('Please sign in.')
    // Viewers can look and download, but not change anything (except their own password and notifications)
    if ((admin as AdminUser).role === 'viewer' && req.method !== 'GET' && req.method !== 'HEAD' && !VIEWER_MAY.some((re) => re.test(req.originalUrl.split('?')[0]))) {
      throw new ForbiddenException({ code: 'view_only', message: 'Your role is view only. Ask a super admin if you need to make changes.' })
    }
    ;(req as any).admin = admin
    return true
  }
}

@Injectable()
export class CollectorGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>()
    const token = tokenFrom(req)
    const c = token ? await this.auth.resolve(token, 'collector') : null
    if (!c) throw new UnauthorizedException('Please sign in.')
    ;(req as any).collector = c
    return true
  }
}

export const adminOf = (req: Request) => (req as any).admin as AdminUser

/** Only super admins may do this (the admin team) */
export function requireSuperAdmin(req: Request) {
  if (adminOf(req).role !== 'super_admin') throw new ForbiddenException({ code: 'super_admin_only', message: 'Only a super admin can manage the admin team.' })
}
export const collectorOf = (req: Request) => (req as any).collector as CollectorUser
