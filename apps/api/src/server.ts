/* ------------------------------------------------------------------
   Builds the server. Used by main.ts (real runs) and by the tests.
------------------------------------------------------------------- */
import 'reflect-metadata'
import { Module, type DynamicModule } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import { AuditInterceptor } from './audit'
import { AuditController } from './controllers/audit.controller'
import { ReviewController } from './controllers/review.controller'
import { ContractorsController } from './controllers/contractors.controller'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import cookieParser from 'cookie-parser'
import { AdminGuard, AuthService, CollectorGuard, ResidentGuard } from './auth'
import { Config } from './config'
import { AdminsController } from './controllers/admins.controller'
import { AppController } from './controllers/app.controller'
import { AuthController } from './controllers/auth.controller'
import { BinsController } from './controllers/bins.controller'
import { CollectionsController } from './controllers/collections.controller'
import { CollectorsController } from './controllers/collectors.controller'
import { FacesController } from './controllers/faces.controller'
import { HouseholdsController } from './controllers/households.controller'
import { MiscController } from './controllers/misc.controller'
import { ResidentController } from './controllers/resident.controller'
import { SiteController } from './controllers/site.controller'
import { Db } from './db'
import { Mailer, MemoryMailer } from './mailer'

@Module({})
class ApiModule {
  static with(db: Db, cfg: Config, mailer: Mailer): DynamicModule {
    return {
      module: ApiModule,
      controllers: [AuthController, AdminsController, AuditController, ReviewController, ContractorsController, AppController, ResidentController, SiteController, CollectorsController, FacesController, HouseholdsController, BinsController, CollectionsController, MiscController],
      providers: [{ provide: Db, useValue: db }, { provide: Config, useValue: cfg }, { provide: Mailer, useValue: mailer }, AuthService, AdminGuard, CollectorGuard, ResidentGuard, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],
    }
  }
}

export async function createServer(db: Db, cfg: Config, opts: { logger?: boolean; mailer?: Mailer } = {}) {
  const app = await NestFactory.create<NestExpressApplication>(ApiModule.with(db, cfg, opts.mailer ?? new MemoryMailer()), { logger: opts.logger === false ? false : ['error', 'warn', 'log'] })
  app.useBodyParser('json', { limit: '2mb' })
  app.use(cookieParser())
  app.disable('x-powered-by')
  // Behind Caddy on the same machine: take the visitor's address from Caddy's X-Forwarded-For (used by the contact form's hourly limit)
  app.set('trust proxy', 'loopback')
  // Basic browser-safety headers on every response
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    next()
  })
  return app
}
