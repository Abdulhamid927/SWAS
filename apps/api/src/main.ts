/* ------------------------------------------------------------------
   Start the SWAS API.
     node dist/main.js          → the PILOT database (starts empty; real field data only)
     node dist/main.js --demo   → a separate DEMO database for testing with fictional data
   With DATABASE_URL set, it uses that PostgreSQL server instead (production).
   The first time it starts with no admin account, it creates one.
------------------------------------------------------------------- */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Config } from './config'
import { Db } from './db'
import { hashPassword, tempPassword } from './lib'
import { Mailer, OutboxMailer, ResendMailer } from './mailer'
import { createServer } from './server'

const ROOT = resolve(__dirname, '..')
const demo = process.argv.includes('--demo')
const port = Number(process.env.PORT) || 3001

async function ensureAdmin(db: Db) {
  const n = (await db.one<{ n: number }>('select count(*)::int as n from admins'))!.n
  if (n) return
  const username = process.env.SWAS_ADMIN_USERNAME ?? 'abdulhamid'
  let password = process.env.SWAS_ADMIN_PASSWORD
  let where = 'SWAS_ADMIN_PASSWORD'
  // Dev PC only: reuse the sample dashboard password so there's one login to remember
  const sample = join(ROOT, '..', '..', 'SAMPLE-LOGIN.txt')
  if (!password && db.kind === 'pglite' && existsSync(sample)) {
    password = /^Password:\s*(\S+)/m.exec(readFileSync(sample, 'utf8'))?.[1]
    where = 'SAMPLE-LOGIN.txt'
  }
  if (!password) {
    password = tempPassword()
    where = join(ROOT, 'FIRST-ADMIN.txt')
    writeFileSync(where, `SWAS first admin account\n\nUsername: ${username}\nPassword: ${password}\n\nSign in and change this password, then delete this file.\n`)
  }
  await db.query('insert into admins (username, name, password_hash) values ($1, $2, $3)', [username, process.env.SWAS_ADMIN_NAME ?? 'Mr Abdulhamid', await hashPassword(password)])
  console.log(`Created admin "${username}" (password from ${where}).`)
}

async function main() {
  const url = process.env.DATABASE_URL
  if (url && demo) throw new Error('--demo only works with the local database, never with DATABASE_URL')
  const dir = join(ROOT, 'data', demo ? 'demo' : 'pilot')
  const db = await Db.open(url ? { url } : { dir })
  await ensureAdmin(db)
  const cfg = new Config(process.env.SWAS_STORAGE_DIR ?? join(ROOT, 'storage', demo ? 'demo' : 'pilot'), undefined, undefined, undefined, demo ? 'demo' : 'pilot', process.env.CONTACT_TO || undefined)
  // Sign-in codes: real email when configured; on a dev PC they go to OUTBOX.txt
  let mailer: Mailer
  if (process.env.RESEND_API_KEY) {
    if (!process.env.MAIL_FROM) throw new Error('Set MAIL_FROM (for example "SWAS <codes@your-domain>") along with RESEND_API_KEY')
    mailer = new ResendMailer(process.env.RESEND_API_KEY, process.env.MAIL_FROM)
  } else if (url) {
    throw new Error('Collectors sign in with emailed codes: set RESEND_API_KEY and MAIL_FROM on the server')
  } else {
    mailer = new OutboxMailer(join(dir, 'OUTBOX.txt'))
    console.log(`No email account set: sign-in codes are written to ${join(dir, 'OUTBOX.txt')}`)
  }
  const app = await createServer(db, cfg, { mailer })
  await app.listen(port, '127.0.0.1')
  console.log(`SWAS API on http://localhost:${port} · ${url ? 'PostgreSQL' : `local database (${demo ? 'DEMO, fictional data' : 'PILOT'})`}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
