/* ------------------------------------------------------------------
   The admin team (dashboard accounts) and their roles.
   - Everyone signed in can see the team; only super admins change it.
   - A new admin gets an emailed link to choose their own password;
     nobody else ever sees or sets it. A reset works the same way.
   - Rules that stop a lockout: nobody changes their own role or
     switches themselves off, and there is always one active super admin.
------------------------------------------------------------------- */
import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'
import { AdminGuard, AuthService, ROLES, adminOf, requireSuperAdmin, type AdminRole } from '../auth'
import { Db } from '../db'
import { addEvent } from '../events'
import { newToken, parse, sha256 } from '../lib'
import { Mailer, adminLinkEmail } from '../mailer'

export const LINK_DAYS = 7
const Id = z.string().uuid()
const Role = z.enum(ROLES as [AdminRole, ...AdminRole[]])
const Invite = z.object({
  name: z.string().trim().min(2).max(100),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,40}$/, 'Usernames use 3 to 40 letters, numbers, dots, dashes or underscores'),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(200),
  role: Role,
})
const Change = z.object({ name: z.string().trim().min(2).max(100).optional(), email: z.string().trim().toLowerCase().email('Enter a valid email').max(200).optional(), role: Role.optional() })

export const ROLE_LABEL: Record<AdminRole, string> = { super_admin: 'Super admin', operations: 'Operations', viewer: 'Viewer' }

/** Where the dashboard lives, for links in emails */
export const adminUrl = () => (process.env.SWAS_ADMIN_URL ?? (process.env.DATABASE_URL ? 'https://admin.swaswaste.com' : 'http://localhost:5173')).replace(/\/$/, '')

@Controller('api/admins')
@UseGuards(AdminGuard)
export class AdminsController {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Mailer) private readonly mailer: Mailer,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @Get()
  async list() {
    const { rows } = await this.db.query(
      `select a.id, a.username, a.name, a.email, a.role, a.active, a.created_at, a.last_active_at, a.deactivated_at,
              a.password_hash is not null as password_set, a.password_set_at, i.name as invited_by_name,
              (select max(l.created_at) from admin_links l where l.admin_id = a.id and l.used_at is null and l.expires_at > now()) as link_sent_at
         from admins a left join admins i on i.id = a.invited_by
        order by a.active desc, a.created_at`,
    )
    return { admins: rows }
  }

  /** Add someone: they get an email with a link to choose their password */
  @Post()
  async invite(@Req() req: Request, @Body() body: unknown) {
    requireSuperAdmin(req)
    const b = parse(Invite, body)
    const me = adminOf(req)
    const clash = await this.db.one('select username, email from admins where lower(username) = $1 or lower(email) = $2', [b.username, b.email])
    if (clash) throw new ConflictException(clash.username?.toLowerCase() === b.username ? 'That username is taken. Choose another.' : 'An admin already uses this email.')
    const a = await this.db.one('insert into admins (username, name, email, role, invited_by) values ($1, $2, $3, $4, $5) returning id, username, name, email, role', [b.username, b.name, b.email, b.role, me.id])
    const sent = await this.sendLink(a, 'invite', me)
    await addEvent(this.db, 'admin', `${a.name} added to the admin team`, { detail: `${ROLE_LABEL[a.role as AdminRole]} · by ${me.name}`, link: '/team' })
    return { admin: a, ...sent }
  }

  @Patch(':id')
  async change(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    requireSuperAdmin(req)
    parse(Id, id)
    const b = parse(Change, body)
    const me = adminOf(req)
    const a = await this.find(id)
    if (b.role && b.role !== a.role) {
      if (a.id === me.id) throw new BadRequestException('You can’t change your own role. Ask another super admin.')
      if (a.role === 'super_admin') await this.keepOneSuperAdmin(a.id)
    }
    if (b.email && b.email !== a.email) {
      const clash = await this.db.one('select id from admins where lower(email) = $1 and id <> $2', [b.email, a.id])
      if (clash) throw new ConflictException('An admin already uses this email.')
    }
    const u = await this.db.one(
      'update admins set name = coalesce($2, name), email = coalesce($3, email), role = coalesce($4, role) where id = $1 returning id, username, name, email, role, active',
      [a.id, b.name ?? null, b.email ?? null, b.role ?? null],
    )
    if (b.role && b.role !== a.role) await addEvent(this.db, 'admin', `${u.name} is now ${ROLE_LABEL[u.role as AdminRole]}`, { detail: `Was ${ROLE_LABEL[a.role as AdminRole]} · by ${me.name}`, link: '/team' })
    return { admin: u }
  }

  /** Switch off: signed out everywhere, can't sign in, links stop working. Nothing is deleted. */
  @Post(':id/deactivate')
  @HttpCode(200)
  async deactivate(@Req() req: Request, @Param('id') id: string) {
    requireSuperAdmin(req)
    parse(Id, id)
    const me = adminOf(req)
    const a = await this.find(id)
    if (a.id === me.id) throw new BadRequestException('You can’t switch yourself off.')
    if (!a.active) return { ok: true }
    if (a.role === 'super_admin') await this.keepOneSuperAdmin(a.id)
    await this.db.query('update admins set active = false, deactivated_at = now() where id = $1', [a.id])
    await this.db.query('update admin_links set used_at = now() where admin_id = $1 and used_at is null', [a.id])
    await this.auth.endAllSessions('admin', a.id)
    await addEvent(this.db, 'admin', `${a.name} switched off`, { detail: `by ${me.name}`, link: '/team' })
    return { ok: true }
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  async reactivate(@Req() req: Request, @Param('id') id: string) {
    requireSuperAdmin(req)
    parse(Id, id)
    const a = await this.find(id)
    await this.db.query('update admins set active = true, deactivated_at = null where id = $1', [a.id])
    await addEvent(this.db, 'admin', `${a.name} switched back on`, { detail: `by ${adminOf(req).name}`, link: '/team' })
    return { ok: true }
  }

  /** Email a new link: the invite again if they never set a password, otherwise a password reset */
  @Post(':id/send-link')
  @HttpCode(200)
  async resend(@Req() req: Request, @Param('id') id: string) {
    requireSuperAdmin(req)
    parse(Id, id)
    const me = adminOf(req)
    const a = await this.find(id)
    if (!a.active) throw new BadRequestException('Switch them back on first.')
    if (!a.email) throw new BadRequestException('Add an email for them first.')
    const purpose = a.password_hash ? 'reset' : 'invite'
    return { purpose, ...(await this.sendLink(a, purpose, me)) }
  }

  private async find(id: string) {
    const a = await this.db.one('select id, username, name, email, role, active, password_hash from admins where id = $1', [id])
    if (!a) throw new NotFoundException('Admin not found.')
    return a
  }

  private async keepOneSuperAdmin(exceptId: string) {
    const n = (await this.db.one<{ n: number }>("select count(*)::int as n from admins where role = 'super_admin' and active and id <> $1", [exceptId]))!.n
    if (!n) throw new BadRequestException('SWAS needs at least one active super admin. Make someone else a super admin first.')
  }

  /** Make a one-time link (only its hash is stored) and email it. Older unused links for this admin stop working. */
  private async sendLink(a: { id: string; name: string; username: string; email: string }, purpose: 'invite' | 'reset', by: { id: string; name: string }) {
    const token = newToken()
    await this.db.query('update admin_links set used_at = now() where admin_id = $1 and used_at is null', [a.id])
    await this.db.query('insert into admin_links (admin_id, token_hash, purpose, created_by, expires_at) values ($1, $2, $3, $4, $5)', [a.id, sha256(token), purpose, by.id, new Date(Date.now() + LINK_DAYS * 24 * 3600_000)])
    const link = `${adminUrl()}/set-password?token=${token}`
    try {
      await this.mailer.send(adminLinkEmail(a.email, a.name, a.username, link, purpose, by.name, LINK_DAYS))
      return { emailed: true as const, sentTo: a.email }
    } catch (e) {
      console.error('Could not send an admin password link email:', (e as Error)?.message ?? e)
      // The email didn't go: give the link to the super admin to pass on themselves
      return { emailed: false as const, sentTo: a.email, link }
    }
  }
}
