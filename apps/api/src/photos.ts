/* Saving a photo: shared by the collector app and the residents' app. */
import { BadRequestException } from '@nestjs/common'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Config } from './config'
import type { Queryable } from './db'

export const MIME_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

/** Throws 400 unless there is a JPEG, PNG or WebP file; returns its extension */
export function checkPhoto(file: Express.Multer.File | undefined): string {
  if (!file) throw new BadRequestException('file: missing')
  const ext = MIME_EXT[file.mimetype]
  if (!ext) throw new BadRequestException('file: must be a JPEG, PNG or WebP photo')
  return ext
}

/** Checks the file, writes it to storage and records it. Safe to repeat for the same id. */
export async function savePhoto(
  cfg: Config,
  db: Queryable,
  p: { id: string; ownerType: 'property' | 'bin' | 'report' | 'report_after' | 'admin_face' | 'collector_face' | 'resident_face'; ownerId: string; file: Express.Multer.File | undefined; takenAt?: string },
) {
  const ext = checkPhoto(p.file)
  const file = p.file!
  await mkdir(cfg.storageDir, { recursive: true })
  const name = `${p.id}.${ext}`
  await writeFile(join(cfg.storageDir, name), file.buffer)
  const taken = p.takenAt && !Number.isNaN(Date.parse(p.takenAt)) ? new Date(Math.min(Date.parse(p.takenAt), Date.now())) : null
  await db.query('insert into photos (id, owner_type, owner_id, path, mime, bytes, taken_at) values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing', [p.id, p.ownerType, p.ownerId, name, file.mimetype, file.size, taken])
}
