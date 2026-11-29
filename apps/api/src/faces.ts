/* Profile pictures ("faces"): one per admin, collector or resident account.
   Stored like any photo, with owner_type admin_face, collector_face or resident_face.
   A new picture replaces the old one: the old row and file are deleted. */
import { BadRequestException, PayloadTooLargeException, type CallHandler, type ExecutionContext, type NestInterceptor, type Type } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { Config } from './config'
import type { Queryable } from './db'
import { savePhoto } from './photos'

export type FaceKind = 'admin' | 'collector' | 'resident'
export const FACE_KINDS: FaceKind[] = ['admin', 'collector', 'resident']
export const PICTURE_MAX_BYTES = 1_000_000
const TOO_BIG = 'file: the picture must be under 1 MB'
const ownerType = (kind: FaceKind) => `${kind}_face` as const

/** Upload interceptor for a picture in the multipart field "file": Multer's size error becomes a plain 400 */
export function PictureUpload(): Type<NestInterceptor> {
  const Base = FileInterceptor('file', { limits: { fileSize: PICTURE_MAX_BYTES } })
  class Picture extends Base {
    async intercept(ctx: ExecutionContext, next: CallHandler) {
      try {
        return await super.intercept(ctx, next)
      } catch (e) {
        if (e instanceof PayloadTooLargeException) throw new BadRequestException(TOO_BIG)
        throw e
      }
    }
  }
  return Picture
}

async function deleteFiles(cfg: Config, rows: { path: string }[]) {
  await Promise.all(rows.map((r) => unlink(join(cfg.storageDir, r.path)).catch(() => {})))
}

/** Saves the new picture, then deletes the person's older ones (rows and files). Returns the new photo id. */
export async function setFace(cfg: Config, db: Queryable, kind: FaceKind, ownerId: string, file: Express.Multer.File | undefined): Promise<string> {
  if (file && file.size > PICTURE_MAX_BYTES) throw new BadRequestException(TOO_BIG)
  const id = randomUUID()
  await savePhoto(cfg, db, { id, ownerType: ownerType(kind), ownerId, file })
  const { rows } = await db.query<{ path: string }>('delete from photos where owner_type = $1 and owner_id = $2 and id <> $3 returning path', [ownerType(kind), ownerId, id])
  await deleteFiles(cfg, rows)
  return id
}

/** Deletes the person's picture (row and file). False when there was none. */
export async function removeFace(cfg: Config, db: Queryable, kind: FaceKind, ownerId: string): Promise<boolean> {
  const { rows } = await db.query<{ path: string }>('delete from photos where owner_type = $1 and owner_id = $2 returning path', [ownerType(kind), ownerId])
  await deleteFiles(cfg, rows)
  return rows.length > 0
}

/** Who has a picture, and which photo it is. A household shows the picture of its open, non-rejected resident account. */
export async function faceMap(db: Queryable) {
  const { rows } = await db.query<{ owner_type: string; owner_id: string; id: string }>(`select owner_type, owner_id, id from photos where owner_type in ('admin_face', 'collector_face', 'resident_face') order by received_at, id`)
  const out = { admin: {} as Record<string, string>, collector: {} as Record<string, string>, resident: {} as Record<string, string>, household: {} as Record<string, string> }
  for (const r of rows) out[r.owner_type.replace('_face', '') as FaceKind][r.owner_id] = r.id
  const hh = await db.query<{ property_id: string; id: string }>(
    `select distinct on (a.property_id) a.property_id, p.id
       from photos p join resident_accounts a on a.id = p.owner_id
      where p.owner_type = 'resident_face' and a.property_id is not null and a.closed_at is null and a.status <> 'rejected'
      order by a.property_id, p.received_at desc, p.id`,
  )
  for (const r of hh.rows) out.household[r.property_id] = r.id
  return out
}
