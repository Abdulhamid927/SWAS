/* QR labels: the code format, making a new code, and what a bin's label field may hold */
import { z } from 'zod'
import type { Queryable } from './db'

export const QrCode = z.string().trim().toUpperCase().regex(/^QR-\d{4,}$/, 'A QR code looks like QR-0001')
/** A label for a bin: an existing code, or "new" (any capitals) to make one there and then */
export const LabelChoice = z.union([z.string().trim().toLowerCase().pipe(z.literal('new')), QrCode])

/** Make one new label code (QR-0001, QR-0002 …), unused, ready to go on a bin or be printed */
export async function makeLabel(q: Queryable): Promise<string> {
  const n = (await q.query<{ n: string }>(`select nextval('qr_seq') as n`)).rows[0].n
  const code = `QR-${String(n).padStart(4, '0')}`
  await q.query('insert into qr_codes (code) values ($1)', [code])
  return code
}
