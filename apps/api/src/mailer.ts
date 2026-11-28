/* ------------------------------------------------------------------
   Sending email (sign-in codes for the collector app).
   - Production: Resend (resend.com), set RESEND_API_KEY and MAIL_FROM
     in the server's settings. Never put the key in code or chat.
   - Dev PC: no email account needed. Messages are written to
     OUTBOX.txt in the database folder instead, so codes can be read
     there while testing.
   - Tests: kept in memory.
------------------------------------------------------------------- */
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
}

export abstract class Mailer {
  abstract send(m: Mail): Promise<void>
}

/** Dev PC only: appends each message to a text file */
export class OutboxMailer extends Mailer {
  constructor(readonly file: string) {
    super()
  }
  async send(m: Mail) {
    mkdirSync(dirname(this.file), { recursive: true })
    appendFileSync(this.file, `---- ${new Date().toISOString()}\nTo: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n\n`)
  }
}

/** Tests: remembers what was sent */
export class MemoryMailer extends Mailer {
  sent: Mail[] = []
  async send(m: Mail) {
    this.sent.push(m)
  }
}

/** Production: Resend's HTTP API (free tier covers the pilot easily) */
export class ResendMailer extends Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {
    super()
  }
  async send(m: Mail) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    })
    if (!res.ok) throw new Error(`Email not sent (Resend ${res.status})`)
  }
}

const esc = (s: string) => s.replace(/[<>&"]/g, '')

/** The sign-in code email, plain and branded. purpose 'verify' is for a new sign-up confirming their email. */
export function codeEmail(to: string, name: string, code: string, minutes: number, purpose: 'sign-in' | 'verify' = 'sign-in', app: 'collector' | 'resident' = 'collector'): Mail {
  const first = name.split(/\s+/)[0]
  const what = purpose === 'verify' ? 'code to confirm your email' : 'sign-in code'
  // Collectors and residents get the same kind of code, in their own words
  const product = app === 'resident' ? 'residents’ dashboard' : 'Collector'
  return {
    to,
    subject: purpose === 'verify' ? `${code} confirms your SWAS email` : `${code} is your SWAS sign-in code`,
    text: `Hello ${first},\n\nYour SWAS ${product} ${what} is ${code}. It expires in ${minutes} minutes.\n\nIf you didn't ask for this code, you can ignore this email.\n\nUrbanice · AEPB waste collection pilot`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#121714">
<p style="font-size:13px;font-weight:bold;color:#063B19;margin:0 0 16px">SWAS · AEPB pilot</p>
<p style="margin:0 0 8px">Hello ${esc(first)},</p>
<p style="margin:0 0 16px">Your SWAS ${product} ${what} is:</p>
<p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:0 0 16px;color:#063B19">${code}</p>
<p style="margin:0 0 16px;color:#545c57">It expires in ${minutes} minutes. If you didn't ask for this code, you can ignore this email.</p>
<p style="font-size:12px;color:#7c847f;margin:0">Urbanice · AEPB waste collection pilot</p></div>`,
  }
}

/** Sent when an admin approves a collector who signed up in the app */
export function approvedEmail(to: string, name: string, code: string): Mail {
  const first = name.split(/\s+/)[0]
  return {
    to,
    subject: 'Your SWAS Collector account is approved',
    text: `Hello ${first},\n\nAn admin approved your SWAS Collector account (${code}). Open the SWAS Collector app and sign in with this email.\n\nUrbanice Firm Ltd. · AEPB waste collection pilot`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#121714">
<p style="font-size:13px;font-weight:bold;color:#063B19;margin:0 0 16px">SWAS · AEPB pilot</p>
<p style="margin:0 0 8px">Hello ${esc(first)},</p>
<p style="margin:0 0 16px">An admin approved your SWAS Collector account <b>${esc(code)}</b>. Open the SWAS Collector app and sign in with this email.</p>
<p style="font-size:12px;color:#7c847f;margin:0">Urbanice Firm Ltd. · AEPB waste collection pilot</p></div>`,
  }
}

/** A link for an admin to set their dashboard password: 'invite' for someone new, 'reset' when a super admin resets it */
export function adminLinkEmail(to: string, name: string, username: string, link: string, purpose: 'invite' | 'reset', by: string, days: number): Mail {
  const first = name.split(/\s+/)[0]
  const intro =
    purpose === 'invite'
      ? `${by} added you to the SWAS admin dashboard for the AEPB waste pilot. Your username is ${username}. Choose your password with this link:`
      : `${by} reset your SWAS dashboard password. Your username is ${username}. Choose a new password with this link:`
  const introHtml =
    purpose === 'invite'
      ? `${esc(by)} added you to the SWAS admin dashboard for the AEPB waste pilot. Your username is <b>${esc(username)}</b>. Choose your password with this link:`
      : `${esc(by)} reset your SWAS dashboard password. Your username is <b>${esc(username)}</b>. Choose a new password with this link:`
  return {
    to,
    subject: purpose === 'invite' ? 'You’ve been added to the SWAS dashboard' : 'Set a new SWAS dashboard password',
    text: `Hello ${first},

${intro}

${link}

The link works once and expires in ${days} days. If you weren't expecting this, you can ignore this email.

Urbanice Firm Ltd. · AEPB waste collection pilot`,
    html: `<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;color:#121714">
<p style="font-size:13px;font-weight:bold;color:#063B19;margin:0 0 16px">SWAS · AEPB pilot</p>
<p style="margin:0 0 8px">Hello ${esc(first)},</p>
<p style="margin:0 0 20px">${introHtml}</p>
<p style="margin:0 0 20px"><a href="${esc(link)}" style="display:inline-block;background:#063B19;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">${purpose === 'invite' ? 'Choose my password' : 'Set a new password'}</a></p>
<p style="margin:0 0 16px;color:#545c57;font-size:13px">The link works once and expires in ${days} days. If you weren't expecting this, you can ignore this email.</p>
<p style="font-size:12px;color:#7c847f;margin:0">Urbanice Firm Ltd. · AEPB waste collection pilot</p></div>`,
  }
}

/** Sent when the office approves a resident's sign-up: how to sign in, and that the labels are coming */
export function residentApprovedEmail(to: string, name: string): Mail {
  const first = name.split(/\s+/)[0]
  const link = 'https://resident.swaswaste.com'
  return {
    to,
    subject: 'You’re approved. Your SWAS labels are on the way',
    text: `Hello ${first},\n\nThe office approved your SWAS sign-up. Your bin labels are on the way.\n\nSign in with this email at ${link}. We will send you a 6-digit code each time.\n\nUrbanice Firm Ltd. · AEPB waste collection pilot`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#121714">
<p style="font-size:13px;font-weight:bold;color:#063B19;margin:0 0 16px">SWAS · AEPB pilot</p>
<p style="margin:0 0 8px">Hello ${esc(first)},</p>
<p style="margin:0 0 16px">The office approved your SWAS sign-up. Your bin labels are on the way.</p>
<p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;background:#063B19;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">Sign in</a></p>
<p style="margin:0 0 16px;color:#545c57;font-size:13px">Use this email address. We will send you a 6-digit code each time.</p>
<p style="font-size:12px;color:#7c847f;margin:0">Urbanice Firm Ltd. · AEPB waste collection pilot</p></div>`,
  }
}

/** Sent when the office can't approve a resident's sign-up: the reason, and that they can try again */
export function residentRejectedEmail(to: string, name: string, reason: string): Mail {
  const first = name.split(/\s+/)[0]
  return {
    to,
    subject: 'We couldn’t approve your SWAS sign-up',
    text: `Hello ${first},\n\nWe couldn’t approve your SWAS sign-up: ${reason}\n\nYou can sign up again with corrected details at https://resident.swaswaste.com, or ask the office.\n\nUrbanice Firm Ltd. · AEPB waste collection pilot`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#121714">
<p style="font-size:13px;font-weight:bold;color:#063B19;margin:0 0 16px">SWAS · AEPB pilot</p>
<p style="margin:0 0 8px">Hello ${esc(first)},</p>
<p style="margin:0 0 16px">We couldn’t approve your SWAS sign-up: <b>${esc(reason)}</b></p>
<p style="margin:0 0 16px;color:#545c57;font-size:13px">You can sign up again with corrected details at https://resident.swaswaste.com, or ask the office.</p>
<p style="font-size:12px;color:#7c847f;margin:0">Urbanice Firm Ltd. · AEPB waste collection pilot</p></div>`,
  }
}

/** Sent when the team asks to send a resident the way in: where to sign in, and that they use this email */
export function residentInstructionsEmail(to: string, name: string): Mail {
  const first = name.split(/\s+/)[0]
  const link = 'https://resident.swaswaste.com'
  return {
    to,
    subject: 'How to sign in to your SWAS residents’ dashboard',
    text: `Hello ${first},

The SWAS team set up your residents’ dashboard, where you can see your collection days and report problems.

Sign in with this email at ${link}. We will send you a 6-digit code each time, so there is no password to remember.

Urbanice Firm Ltd. · AEPB waste collection pilot`,
    html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#121714">
<p style="font-size:13px;font-weight:bold;color:#063B19;margin:0 0 16px">SWAS · AEPB pilot</p>
<p style="margin:0 0 8px">Hello ${esc(first)},</p>
<p style="margin:0 0 16px">The SWAS team set up your residents’ dashboard, where you can see your collection days and report problems.</p>
<p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;background:#063B19;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">Sign in</a></p>
<p style="margin:0 0 16px;color:#545c57;font-size:13px">Use this email address. We will send you a 6-digit code each time, so there is no password to remember.</p>
<p style="font-size:12px;color:#7c847f;margin:0">Urbanice Firm Ltd. · AEPB waste collection pilot</p></div>`,
  }
}
