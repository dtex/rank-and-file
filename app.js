import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
import Stripe from 'stripe'
import fastifyCookie from '@fastify/cookie'
import fastifyRateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import { createAccounts } from './services/accounts.js'
import { createAnalysis } from './services/analysis.js'
import { createBilling } from './services/billing.js'
import { loadConfig } from './services/config.js'
import { loadPlan } from './services/entitlement.js'
import { createMailer } from './services/mailer.js'
import { createStore } from './services/store.js'
import { createEngine } from './services/stockfish.js'
import accountRoutes from './routes/account.js'
import authRoutes, { SESSION_COOKIE, sessionCookie } from './routes/auth.js'
import billingRoutes, { stripeWebhook } from './routes/billing.js'
import legalRoutes from './routes/legal.js'
import missionRoutes from './routes/missions.js'
import adminRoutes from './routes/admin.js'
import settingsRoutes from './routes/settings.js'
import siteRoutes from './routes/site.js'
import syncRoutes from './routes/sync.js'
import welcomeRoutes from './routes/welcome.js'
import { LOGIN_PATH, esc, gatePage } from './services/site.js'

const ROOT = path.dirname(fileURLToPath(import.meta.url))

/** Paths a signed-in user may use before finishing the consent step. */
const BEFORE_CONSENT = ['/api/me', '/api/account']

export function buildApp({ pool, config = loadConfig(), fetchImpl = fetch, mailer, stripe, engine, logger = true } = {}) {
  const app = Fastify({
    trustProxy: config.trustProxy,
    // Query strings can carry sign-in codes and tokens, so they stay out of the log.
    logger: logger && { serializers: { req: (req) => ({ method: req.method, url: req.url.split('?')[0], remoteAddress: req.ip }) } },
  })
  const store = createStore(pool)
  const accounts = createAccounts(pool, { secret: config.sessionSecret })
  stripe ??= config.stripe.secretKey ? new Stripe(config.stripe.secretKey) : null
  const billing = createBilling({ pool, config, stripe })
  // The chess engine reads games in the background. It starts when woken: at boot (start.js) and after each sync.
  const analysis = config.analysis.on ? createAnalysis({ store, engine: engine ?? createEngine({ path: config.analysis.enginePath }), log: app.log }) : null
  app.addHook('onClose', async () => analysis?.stop())
  app.decorate('ctx', {
    pool, store, accounts, billing, config, fetchImpl, analysis,
    mailer: mailer ?? createMailer(config, app.log),
    // Deleting an account also removes the customer at Stripe, ending any subscription.
    beforeDelete: (user) => billing.forget(user),
  })
  app.decorateRequest('user', null)
  app.decorateRequest('cb', null)

  /** The signed-in user making a request, or null. The API and the server's own pages both ask here. */
  app.decorate('visitor', async (req, reply) => {
    const user = await accounts.sessionUser(req.cookies[SESSION_COOKIE])
    // A remembered session rolls forward with use, and its cookie has to roll with it.
    if (user?.session.renewed && user.session.remember) reply.setCookie(SESSION_COOKIE, req.cookies[SESSION_COOKIE], sessionCookie(config, true))
    return user
  })
  app.decorate('isAdmin', (user) => !!user?.email && config.adminEmails.has(user.email))

  app.register(fastifyCookie, { secret: config.sessionSecret })
  app.register(fastifyRateLimit, { global: false })

  // Requests that change something must come from our own pages. Together with
  // SameSite cookies this stops other sites acting as a signed-in user.
  app.addHook('onRequest', async (req, reply) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return
    const { origin } = req.headers
    // The one exception is a sign-in provider returning the user with a form POST (see routes/auth.js).
    if (req.routeOptions.config?.anyOrigin) return
    if (origin && origin !== config.origin) return reply.code(403).send({ error: 'That request came from another site.' })
  })

  // Nothing on these pages needs another site: no outside scripts, fonts, frames or form targets.
  const csp = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'",
    "connect-src 'self'", "form-action 'self'", "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'",
  ].join('; ')
  app.addHook('onSend', async (req, reply) => {
    reply.header('Content-Security-Policy', csp)
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    reply.header('Referrer-Policy', 'same-origin')
    if (config.secureCookies) reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    // Personal data must not sit in a shared cache.
    if (req.url.startsWith('/api/') || req.url.startsWith('/auth/')) reply.header('Cache-Control', 'no-store')
  })

  // Errors thrown with a statusCode are messages for the user; anything else is a bug.
  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500
    if (status >= 500) req.log.error(err)
    const { statusCode, message, stack, name, code, ...extra } = err
    const said = status >= 500 ? 'Something went wrong on our side.' : message
    // A person looking at one of the server's own pages gets a page back; the app and scripts get JSON.
    if (!req.url.startsWith('/api/') && req.headers.accept?.includes('text/html')) {
      return reply.code(status).type('text/html').send(gatePage({
        config, title: 'That did not work',
        body: `<h2>That did not work</h2><p role="alert">${esc(said)}</p><div><a class="btn" href="${LOGIN_PATH}">Back to Rank and File</a></div>`,
      }))
    }
    reply.code(status).send({ error: said, ...(status < 500 ? extra : {}) })
  })

  // The marketing site has the root; the app itself is one page at /app (routes/site.js). Sign-in, the
  // steps before the app opens and the admin screens are pages the server writes, each with its own routes.
  app.register(fastifyStatic, { root: path.join(ROOT, 'public'), index: false })
  app.register(siteRoutes)
  app.register(authRoutes)
  app.register(legalRoutes)
  app.register(stripeWebhook)
  app.register(welcomeRoutes)
  app.register(adminRoutes)

  // Everything under /api belongs to the signed-in user and works only on their data.
  app.register(async (api) => {
    api.addHook('preHandler', async (req, reply) => {
      const user = await app.visitor(req, reply)
      if (!user) return reply.code(401).send({ error: 'Sign in to continue.' })
      req.user = user
      const admin = app.isAdmin(user)
      // `slips`: whether this user is shown the Slips and Tips screen yet.
      req.cb = { store: store.forUser(user.id), fetchImpl, plan: await loadPlan(pool, user, { billing: billing.enabled }), admin, slips: admin || config.slipsFor === 'everyone' }
      if (!user.accepted_terms_at && !BEFORE_CONSENT.some((p) => req.url.startsWith(p))) {
        return reply.code(403).send({ error: 'Accept the terms to continue.', needsConsent: true })
      }
    })
    api.register(accountRoutes)
    api.register(billingRoutes)
    api.register(syncRoutes)
    api.register(settingsRoutes)
    api.register(missionRoutes)
  })
  return app
}
