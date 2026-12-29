// What a new account does before the app opens: confirm its age and accept the terms, then say where
// it plays. Both are pages written here, with plain forms. /app sends people here until they are done.
import { adviceThreshold } from '../services/advice.js'
import { CONSENT_TEXT } from '../services/accounts.js'
import { locked } from '../services/engine.js'
import { saveSettings } from '../services/settings.js'
import { APP_PATH, LOGIN_PATH, WELCOME_PATH, esc, gatePage, parseForms, sendPage } from '../services/site.js'
import { SITES, SITE_IDS, hasUsername, usernamesOf } from '../services/sites.js'
import { SESSION_COOKIE } from './auth.js'

const LEGAL = `<a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>`
const alert = (problem) => (problem ? `<p style="color:var(--bad);margin:0" role="alert">${esc(problem)}</p>` : '')

export default async function welcomeRoutes(app) {
  const { accounts, config, store } = app.ctx
  parseForms(app)

  // Everything here is for someone signed in.
  app.addHook('preHandler', async (req, reply) => {
    req.user = await app.visitor(req, reply)
    if (!req.user) return reply.redirect(LOGIN_PATH)
  })

  /** First sign-in: age and terms are required, marketing email is a separate, unticked choice. */
  const consentPage = (user, problem = '') => gatePage({
    config, title: 'Before you start',
    body: `<div><h2>Before you start</h2><p class="muted" style="margin-top:6px">Signed in as ${esc(user.email)}.</p></div>
      <form class="stack" method="post" action="${WELCOME_PATH}/consent">
        <label class="check"><input id="consent-age" name="age" type="checkbox" required> ${esc(CONSENT_TEXT.age)}</label>
        <label class="check"><input id="consent-terms" name="terms" type="checkbox" required>
          <span>${esc(CONSENT_TEXT.terms)} <span class="muted">(${LEGAL})</span></span></label>
        <label class="check"><input id="consent-marketing" name="marketing" type="checkbox"> <span>${esc(CONSENT_TEXT.marketing)}</span></label>
        ${alert(problem)}
        <div class="row"><button class="pri">Continue</button>
          <button formaction="${WELCOME_PATH}/cancel" formnovalidate>Cancel and delete my account</button></div>
      </form>`,
  })

  /** Asks which accounts to follow: chess.com, Lichess or both. public/welcome.js fills in a username given on a landing page. */
  const accountsPage = (usernames = {}, problem = '') => gatePage({
    config, title: 'Where do you play?', script: '/welcome.js',
    body: `<div><h2>Where do you play?</h2>
        <p class="muted" style="margin-top:6px">Rank and File reads your finished games from the public records of chess.com and lichess.org. Give your username on one or both; it never asks for a password to either.</p></div>
      <form class="stack" id="welcome-form" method="post" action="${WELCOME_PATH}/accounts">
        ${SITE_IDS.map((id) => `<label>${esc(SITES[id].name)} username
          <input id="welcome-username-${id}" name="${id}" type="text" value="${esc(usernames[id] ?? '')}" autocomplete="off" autocapitalize="none" spellcheck="false">
        </label>`).join('\n        ')}
        ${alert(problem)}
        <div><button class="pri">Start</button></div>
      </form>`,
  })

  app.get(WELCOME_PATH, async (req, reply) => {
    if (!req.user.accepted_terms_at) return sendPage(reply, consentPage(req.user))
    const progress = await store.forUser(req.user.id).loadProgress()
    return hasUsername(progress.settings) ? reply.redirect(APP_PATH) : sendPage(reply, accountsPage())
  })

  app.post(`${WELCOME_PATH}/consent`, async (req, reply) => {
    const { age, terms, marketing } = req.body ?? {}
    if (age !== 'on' || terms !== 'on') {
      return sendPage(reply, consentPage(req.user, 'Confirm your age and accept the terms to use Rank and File.'), 400)
    }
    if (!req.user.accepted_terms_at) await accounts.acceptTerms(req.user.id, { marketing: marketing === 'on' })
    return reply.redirect(WELCOME_PATH, 303)
  })

  // Offered only beside the terms, to someone who would rather not accept them. Settings deletes an account that has.
  app.post(`${WELCOME_PATH}/cancel`, async (req, reply) => {
    if (req.user.accepted_terms_at) return reply.redirect(WELCOME_PATH, 303)
    await app.ctx.beforeDelete?.(req.user)
    await accounts.deleteAccount(req.user.id)
    reply.clearCookie(SESSION_COOKIE, { path: '/' })
    return reply.redirect(LOGIN_PATH, 303)
  })

  app.post(`${WELCOME_PATH}/accounts`, async (req, reply) => {
    if (!req.user.accepted_terms_at) return reply.redirect(WELCOME_PATH, 303)
    const mine = store.forUser(req.user.id)
    const usernames = usernamesOf({ usernames: req.body ?? {} })
    try {
      await locked(mine, async () => {
        const { settings } = await mine.loadProgress()
        // Someone who already follows an account has nothing to set up here, and changing one is for Settings, which warns first.
        if (!hasUsername(settings)) await saveSettings(mine, { ...settings, adviceThreshold: adviceThreshold(settings), usernames })
      })
    } catch (err) {
      if (!(err.statusCode < 500)) throw err
      return sendPage(reply, accountsPage(usernames, err.message), err.statusCode)
    }
    return reply.redirect(APP_PATH, 303)
  })
}
