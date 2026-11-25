/* ------------------------------------------------------------------
   Database access.
   - On a server: real PostgreSQL (set DATABASE_URL).
   - On a dev PC with no Postgres installed: PGlite, a full Postgres
     that runs inside Node and keeps its files in a folder.
   Same SQL for both, so moving to a real server needs no code changes.
------------------------------------------------------------------- */
import { PGlite } from '@electric-sql/pglite'
import { Pool } from 'pg'
import { mkdirSync } from 'node:fs'
import { SCHEMA } from './schema'

export interface Queryable {
  query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>
}

export class Db implements Queryable {
  private constructor(
    private readonly pglite: PGlite | null,
    private readonly pool: Pool | null,
    readonly kind: 'pglite' | 'postgres',
  ) {}

  /** url → PostgreSQL; dir → PGlite stored in that folder; neither → PGlite in memory (tests) */
  static async open(opts: { url?: string; dir?: string }): Promise<Db> {
    if (!opts.url && opts.dir) mkdirSync(opts.dir, { recursive: true })
    const db = opts.url ? new Db(null, new Pool({ connectionString: opts.url }), 'postgres') : new Db(new PGlite(opts.dir), null, 'pglite')
    await db.migrate()
    return db
  }

  async query<T = any>(sql: string, params: unknown[] = []): Promise<{ rows: T[] }> {
    if (this.pglite) return this.pglite.query<T>(sql, params)
    const r = await this.pool!.query(sql, params as any[])
    return { rows: r.rows as T[] }
  }

  async one<T = any>(sql: string, params: unknown[] = []): Promise<T | null> {
    return (await this.query<T>(sql, params)).rows[0] ?? null
  }

  /** Run several statements as one unit: all succeed or none do */
  async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    if (this.pglite) return this.pglite.transaction((t) => fn({ query: (s, p) => t.query(s, p ?? []) as any }))
    const client = await this.pool!.connect()
    try {
      await client.query('begin')
      const out = await fn({ query: async (s, p) => ({ rows: (await client.query(s, (p ?? []) as any[])).rows }) })
      await client.query('commit')
      return out
    } catch (e) {
      await client.query('rollback')
      throw e
    } finally {
      client.release()
    }
  }

  async close() {
    if (this.pglite) await this.pglite.close()
    if (this.pool) await this.pool.end()
  }

  /* Apply schema changes that haven't been applied yet, in order */
  private async migrate() {
    await this.query('create table if not exists schema_migrations (version int primary key, applied_at timestamptz not null default now())')
    const done = new Set((await this.query<{ version: number }>('select version from schema_migrations')).rows.map((r) => r.version))
    for (const [i, sql] of SCHEMA.entries()) {
      const version = i + 1
      if (done.has(version)) continue
      await this.tx(async (q) => {
        // PGlite's query() runs one statement; split on the marker used in schema.ts
        for (const stmt of sql.split('--;').map((s) => s.trim()).filter(Boolean)) await q.query(stmt)
        await q.query('insert into schema_migrations (version) values ($1)', [version])
      })
    }
  }
}
