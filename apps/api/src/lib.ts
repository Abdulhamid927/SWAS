/* Small shared helpers: validation, geography, dates, passwords, CSV */
import { BadRequestException } from '@nestjs/common'
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash, randomInt } from 'node:crypto'
import { promisify } from 'node:util'
import type { z } from 'zod'

/* ---------------- validation ---------------- */
export function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value)
  if (!r.success) {
    const first = r.error.issues[0]
    throw new BadRequestException(`${first.path.join('.') || 'body'}: ${first.message}`)
  }
  return r.data
}

/* ---------------- geography ---------------- */
export type LatLng = [number, number]

/** Distance in metres between two points (haversine) */
export function distanceM(a: LatLng, b: LatLng) {
  const R = 6371000
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b[0] - a[0])
  const dLng = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Is a point inside a polygon of [lat, lng] corners (ray casting) */
export function inPolygon(p: LatLng, poly: LatLng[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i]
    const [yj, xj] = poly[j]
    if (yi > p[0] !== yj > p[0] && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/* ---------------- dates (Abuja is UTC+1 all year, no daylight saving) ---------------- */
const LAGOS_OFFSET = 3600_000
/** "2026-11-23" in Abuja time */
export const localDate = (t: Date | number | string) => new Date(new Date(t).getTime() + LAGOS_OFFSET).toISOString().slice(0, 10)
/** 0 = Sunday … 6 = Saturday, for an Abuja date string */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
/** Every date from a to b inclusive */
export function datesBetween(a: string, b: string) {
  const out: string[] = []
  for (let d = new Date(`${a}T00:00:00Z`); d <= new Date(`${b}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10))
  return out
}
/** Start of an Abuja date, as a real instant */
export const startOfLocal = (date: string) => new Date(new Date(`${date}T00:00:00Z`).getTime() - LAGOS_OFFSET)

/* ---------------- passwords & tokens ---------------- */
const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>

export async function hashPassword(pw: string) {
  const salt = randomBytes(16)
  const hash = await scrypt(pw, salt, 32)
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string) {
  const [kind, salt, hash] = stored.split('$')
  if (kind !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64')
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), expected.length)
  return timingSafeEqual(got, expected)
}

export const newToken = () => randomBytes(32).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

/** A temporary password that's easy to read out over the phone: xxxx-xxxx-xxxx, no look-alike characters */
export function tempPassword() {
  const A = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => A[randomInt(A.length)]).join('')).join('-')
}

/* ---------------- CSV ---------------- */
export function toCsv(rows: (string | number | boolean | null | undefined)[][]) {
  const cell = (v: unknown) => {
    let s = v == null ? '' : String(v)
    // Text starting with = + - @ would run as a formula in Excel: keep it plain text
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}
