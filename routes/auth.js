// Signing in and out: OAuth providers and emailed links. No passwords anywhere.
// The sign-in screens are pages written here, with plain forms: /login and the page an emailed link opens.
import { PROVIDERS } from '../services/auth/providers/index.js'
import { authorizeUrl, completeSignIn, newAttempt } from '../services/auth/oauth.js'
import { LINK_MINUTES, SESSION_DAYS, cameFrom, isEmail, normalizeEmail } from '../services/accounts.js'
import { linkEmail } from '../services/mailer.js'
import { APP_PATH, LOGIN_PATH, SITE_NAME, esc, gatePage, parseForms, sendPage } from '../services/site.js'
import { SHARE } from './site.js'
import { locked } from '../services/engine.js'
import { MAX_PLIES } from '../services/chesscom.js'
import { SITES, USERNAME, usernamesOf } from '../services/sites.js'

export const SESSION_COOKIE = 'cb_sid'
const cookieBase = (config) => ({ path: '/', httpOnly: true, sameSite: 'lax', secure: config.secureCookies })
/** A remembered session's cookie is kept for as long as the session; any other goes when the browser closes. */
export const sessionCookie = (config, remember) => ({ ...cookieBase(config), ...(remember ? { maxAge: SESSION_DAYS * 86400 } : {}) })
const ATTEMPT_COOKIE = 'cb_oauth'

const LOGIN_ERRORS = {
  'no-email': 'That account has no verified email address, which Rank and File needs. Verify it there, or use an email link.',
  expired: 'That sign-in attempt timed out. Try again.',
  provider: 'The sign-in could not be completed. Try again.',
  unavailable: 'That sign-in method is not available.',
}
/** What the sign-in screen says it is for. The schema.org data describes the page with the same words. */
const LOGIN_INTRO = 'Opening missions tracked against your chess.com and lichess.org games. There is no password: use an account you already have, or a link sent to your email.'
const LEGAL = `<a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>`
const alert = (problem) => (problem ? `<p style="color:var(--bad);margin:0" role="alert">${esc(problem)}</p>` : '')

export default async function authRoutes(app) {
  const { accounts, config, mailer, fetchImpl, store } = app.ctx
  const base = cookieBase(config)
  const enabled = (id) => (PROVIDERS[id] && config.providers[id] ? PROVIDERS[id] : null)
  const callbackUrl = (id) => `${config.baseUrl}/auth/${id}/callback`
  const limit = (max) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } })

  async function startSession(reply, userId, { remember = false } = {}) {
    const id = await accounts.createSession(userId, { remember })
    reply.setCookie(SESSION_COOKIE, id, sessionCookie(config, remember))
  }
  app.decorate('startSession', startSession)

  /**
   * Signing in with chess.com or Lichess says which account to follow there, so it is not asked for.
   * A username already given for that site is left alone: changing one starts over, which is the user's call.
   */
  async function followAccount(userId, site, username) {
    if (!SITES[site] || !USERNAME.test(username ?? '')) return
    const mine = store.forUser(userId)
    await locked(mine, async () => {
      const p = await mine.loadProgress()
      const usernames = usernamesOf(p.settings)
      if (usernames[site]) return
      p.settings = { ...p.settings, usernames: { ...usernames, [site]: username } }
      // As when a site is added in Settings: nothing shorter is stored for it to re-read.
      p.movesStored = { ...p.movesStored, [site]: MAX_PLIES }
      await mine.saveProgress(p)
    })
  }

  parseForms(app)
  const page = (reply, title, body, status = 200) => sendPage(reply, gatePage({ config, title, body }), status)

  /** Email a sign-in link, if that address may have one now. Throws a message for the user when it cannot be sent. */
  async function sendLink(req, email, landing) {
    const token = await accounts.createLink(email, { cameFrom: cameFrom(landing) })
    if (!token) return
    try {
      await mailer.send({ to: email, ...linkEmail({ baseUrl: config.baseUrl, token, purpose: 'login', minutes: LINK_MINUTES }) })
    } catch (err) {
      req.log.error(`Could not send a sign-in email: ${err.message}`)
      throw Object.assign(new Error('The sign-in email could not be sent. Try again in a moment.'), { statusCode: 502 })
    }
  }

  /** The sign-in screen: each provider that is switched on, then the form that asks for an emailed link. */
  function loginPage({ problem = '', email = '' } = {}) {
    const providers = Object.keys(PROVIDERS).filter(enabled)
    return gatePage({
      config, title: 'Sign in', share: { path: LOGIN_PATH, ...SHARE }, description: `Sign in to ${SITE_NAME}. ${LOGIN_INTRO}`,
      body: `<div><h2>Sign in</h2>
        <p class="muted" style="margin-top:6px">${esc(LOGIN_INTRO)}</p></div>
      ${alert(problem)}
      ${providers.length ? `<div class="stack">${providers.map((id) => `<a class="btn wide" href="/auth/${id}/start">Continue with ${esc(PROVIDERS[id].name)}</a>`).join('')}</div>
      <div class="fine" style="text-align:center">or</div>` : ''}
      <form class="stack" method="post" action="${LOGIN_PATH}">
        <label>Email address
          <input id="login-email" name="email" type="email" required autocomplete="email" value="${esc(email)}">
        </label>
        <button class="pri wide">Email me a sign-in link</button>
      </form>
      <p class="muted" style="margin:0">Rank and File keeps your email address to sign you in. See the ${LEGAL}.</p>`,
    })
  }

  app.get(LOGIN_PATH, async (req, reply) => {
    if (await app.visitor(req, reply)) return reply.redirect(APP_PATH)
    return sendPage(reply, loginPage({ problem: LOGIN_ERRORS[req.query.error] }))
  })

  // Answers the same way whether or not the address has an account, as /auth/magic does.
  app.post(LOGIN_PATH, limit(5), async (req, reply) => {
    const email = normalizeEmail(req.body?.email)
    if (!isEmail(email)) return sendPage(reply, loginPage({ problem: 'Enter a valid email address.', email: req.body?.email ?? '' }), 400)
    try {
      await sendLink(req, email)
    } catch (err) {
      return sendPage(reply, loginPage({ problem: err.message, email }), err.statusCode)
    }
    return page(reply, 'Check your email', `<h2>Check your email</h2>
      <p>If <b>${esc(email)}</b> can receive mail, a sign-in link is on its way. It works once and expires in ${LINK_MINUTES} minutes.</p>
      <div><a href="${LOGIN_PATH}">Use a different address</a></div>`)
  })

  const badLink = (reply, problem, status = 400) => page(reply, 'That link did not work', `<h2>That link did not work</h2>
      <p>${esc(problem)}</p><div><a class="btn" href="${LOGIN_PATH}">Back to sign-in</a></div>`, status)

  // An emailed link opens one of these: /login/link to sign in, /login/confirm for a new address. The page's
  // button makes the request that uses the token, so a mail scanner that merely opens links changes nothing.
  for (const signIn of [true, false]) {
    app.get(`${LOGIN_PATH}/${signIn ? 'link' : 'confirm'}`, async (req, reply) => {
      const token = String(req.query.token ?? '')
      if (!/^[\w-]{1,200}$/.test(token)) return badLink(reply, 'That link is not complete. Ask for a new one.')
      return page(reply, 'Almost there', `<h2>Almost there</h2><p>Select the button to finish.</p>
      <form class="stack" method="post" action="${LOGIN_PATH}/link">
        <input type="hidden" name="token" value="${esc(token)}">
        ${signIn ? `<div><label class="check"><input id="magic-remember" name="remember" type="checkbox">
            <span>Remember me on this computer</span></label>
          <p class="fine caution">Only use this on your own device. Anyone else who uses this browser could open your account.</p></div>` : ''}
        <div><button class="pri">Continue to Rank and File</button></div>
      </form>`)
    })
  }

  app.post(`${LOGIN_PATH}/link`, limit(20), async (req, reply) => {
    const link = await accounts.consumeLink(req.body?.token)
    if (!link) return badLink(reply, 'That link has expired or was already used. Ask for a new one.')
    if (link.purpose === 'change_email') {
      if (!(await accounts.changeEmail(link.userId, link.email))) return badLink(reply, 'Another account already uses that address.', 409)
      return page(reply, 'Email address confirmed', `<h2>Email address confirmed</h2><p>Your account now uses the new address.</p>
      <div><a class="btn pri" href="${APP_PATH}">Continue</a></div>`)
    }
    const userId = await accounts.signIn({ provider: 'email', subject: link.email, email: link.email, cameFrom: link.cameFrom })
    // Remembered only when the box on the page was ticked.
    await startSession(reply, userId, { remember: req.body?.remember === 'on' })
    return reply.redirect(APP_PATH, 303)
  })

  app.get('/auth/:provider/start', limit(20), async (req, reply) => {
    const provider = enabled(req.params.provider)
    if (!provider) return reply.code(404).send({ error: 'That sign-in method is not available.' })
    const attempt = newAttempt()
    reply.setCookie(ATTEMPT_COOKIE, JSON.stringify({ ...attempt, provider: provider.id }), { ...base, signed: true, maxAge: 600 })
    return reply.redirect(authorizeUrl(provider, config.providers[provider.id], attempt, callbackUrl(provider.id)))
  })

  // Apple returns the user with a form POST from its own site. The browser leaves our cookies
  // out of such a request, so this only hands the values on to the usual callback, as a link
  // followed from our own page.
  app.post('/auth/:provider/callback', { config: { ...limit(20).config, anyOrigin: true } }, async (req, reply) => {
    const provider = enabled(req.params.provider)
    if (!provider?.formPost) return reply.code(404).send({ error: 'That sign-in method is not available.' })
    const { code = '', state = '' } = req.body ?? {}
    const next = esc(`/auth/${provider.id}/callback?${new URLSearchParams({ code: String(code), state: String(state) })}`)
    return reply.type('text/html').send(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${next}"><title>Signing in</title><p><a href="${next}">Continue</a></p>`)
  })

  app.get('/auth/:provider/callback', limit(20), async (req, reply) => {
    const fail = (code) => reply.clearCookie(ATTEMPT_COOKIE, base).redirect(`${LOGIN_PATH}?error=${code}`)
    const provider = enabled(req.params.provider)
    if (!provider) return fail('unavailable')

    const cookie = req.unsignCookie(req.cookies[ATTEMPT_COOKIE] || '')
    let attempt = null
    try {
      attempt = cookie.valid ? JSON.parse(cookie.value) : null
    } catch { /* treated as missing */ }
    const { code, state } = req.query
    if (!attempt || attempt.provider !== provider.id || !code || state !== attempt.state) return fail('expired')

    let profile
    try {
      profile = await completeSignIn(provider, config.providers[provider.id], { code, verifier: attempt.verifier }, callbackUrl(provider.id), fetchImpl)
    } catch (err) {
      req.log.warn(err.message)
      return fail('provider')
    }
    // Accounts are matched by email, so an address the provider has not verified is not enough.
    if (!profile.email || !profile.emailVerified) return fail('no-email')

    const userId = await accounts.signIn({ provider: provider.id, subject: profile.subject, email: profile.email })
    await followAccount(userId, provider.id, profile.username)
    // There is no step here to ask, so a provider sign-in is remembered, as it always was.
    await startSession(reply, userId, { remember: true })
    return reply.clearCookie(ATTEMPT_COOKIE, base).redirect(APP_PATH)
  })

  // The landing pages' form asks for a link here (public/lp.js). Always answers the same way, so it cannot be
  // used to find out who has an account. Body: { email, page }: the page's address, with the parameters the ad put on it.
  app.post('/auth/magic', limit(5), async (req, reply) => {
    const email = normalizeEmail(req.body?.email)
    if (!isEmail(email)) return reply.code(400).send({ error: 'Enter a valid email address.' })
    await sendLink(req, email, req.body?.page)
    return { sent: true, minutes: LINK_MINUTES }
  })

  app.post('/auth/logout', async (req, reply) => {
    await accounts.endSession(req.cookies[SESSION_COOKIE])
    reply.clearCookie(SESSION_COOKIE, base)
    return { ok: true }
  })

  // Unsubscribe from marketing email without signing in. The link in an email
  // opens the confirmation page; mail clients' one-click unsubscribe posts directly.
  const plain = (body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rank and File email preferences</title><script src="/theme.js"></script><link rel="stylesheet" href="/app.css">
<body><div class="page"><div class="form">${body}<p><a href="/">Rank and File</a> <span class="tagline">Chess training for the rest of us</span></p></div></div></body></html>`

  app.get('/unsubscribe', async (req, reply) => {
    const ok = accounts.readUnsubscribeToken(req.query.t)
    reply.type('text/html')
    if (!ok) return reply.code(400).send(plain('<h2>This link is not valid</h2><p>You can change email preferences in Settings after signing in.</p>'))
    return plain(`<h2>Stop news and tips emails?</h2><p>You will still get sign-in links and receipts.</p>
      <form method="post" action="/unsubscribe?t=${encodeURIComponent(req.query.t)}"><button class="pri">Unsubscribe</button></form>`)
  })

  app.post('/unsubscribe', async (req, reply) => {
    const userId = accounts.readUnsubscribeToken(req.query.t)
    reply.type('text/html')
    if (!userId) return reply.code(400).send(plain('<h2>This link is not valid</h2>'))
    await accounts.setMarketing(userId, false, 'unsubscribe_link')
    return plain('<h2>You are unsubscribed</h2><p>You will not get news and tips emails from Rank and File.</p>')
  })
}
