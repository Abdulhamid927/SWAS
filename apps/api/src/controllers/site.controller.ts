/* ------------------------------------------------------------------
   The public website (swaswaste.com), no sign-in needed:
     GET  /res/stats    live counters, each hidden until it reaches its level
     POST /res/contact  a message from the contact form
------------------------------------------------------------------- */
import { Body, Controller, Get, Header, HttpCode, HttpException, Inject, Ip, Post } from '@nestjs/common'
import { z } from 'zod'
import { Config } from '../config'
import { Db } from '../db'
import { addEvent } from '../events'
import { parse } from '../lib'
import { Mailer, contactEmail } from '../mailer'
import { gateStats, readStats, type Stats } from '../site'

const Contact = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  phone: z.string().trim().max(30).optional(),
  topic: z.enum(['register', 'missed', 'bin', 'other']),
  message: z.string().trim().min(10, 'Tell us a little more (at least 10 letters)').max(2000),
  /** Hidden trap field: people never see it, bots fill it in */
  website: z.string().optional(),
})

const TOPICS = { register: 'Registering', missed: 'A missed pickup', bin: 'My bin or label', other: 'Something else' } as const

/** At most this many saved messages per connection in a rolling hour */
const PER_HOUR = 5
const HOUR = 3600_000
/** Counters are worked out at most this often */
const STATS_TTL = 10 * 60_000

@Controller('res')
export class SiteController {
  private stats: { at: number; value: Stats } | null = null
  private sentBy = new Map<string, number[]>()

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Config) private readonly cfg: Config,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  @Get('stats')
  @Header('Cache-Control', 'public, max-age=600')
  async getStats(): Promise<Stats> {
    if (!this.stats || Date.now() - this.stats.at > STATS_TTL) this.stats = { at: Date.now(), value: gateStats(await readStats(this.db)) }
    return this.stats.value
  }

  @Post('contact')
  @HttpCode(200)
  async contact(@Body() body: unknown, @Ip() ip: string) {
    const raw = (body ?? {}) as { website?: unknown }
    // A bot filled the trap: answer as if it worked, keep nothing
    if (typeof raw.website === 'string' && raw.website.trim() !== '') return { ok: true }
    const m = parse(Contact, body)
    const now = Date.now()
    const recent = (this.sentBy.get(ip) ?? []).filter((t) => now - t < HOUR)
    if (recent.length >= PER_HOUR) throw new HttpException({ code: 'too_many', message: 'Too many messages from this connection. Please try again in an hour or call the office.' }, 429)
    recent.push(now)
    this.sentBy.set(ip, recent)
    const phone = m.phone || null
    await this.db.query('insert into contact_messages (name, email, phone, topic, message, ip) values ($1, $2, $3, $4, $5, $6)', [m.name, m.email, phone, m.topic, m.message, ip])
    // Until the office email is set (or if it fails), this notification is the office's only copy: keep it whole
    const who = phone ? `${m.email}, ${phone}` : m.email
    await addEvent(this.db, 'website', 'New message from the website', { detail: `${m.name} (${who}) · ${TOPICS[m.topic]}: ${m.message}` })
    if (this.cfg.contactTo) {
      // The message is already saved: a failed email must not lose it or upset the sender
      await this.mailer.send(contactEmail(this.cfg.contactTo, { ...m, phone })).catch((e) => console.error('Contact email not sent:', (e as Error).message))
    }
    return { ok: true }
  }
}
