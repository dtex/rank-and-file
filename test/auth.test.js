import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, verify } from 'node:crypto'
import { client, signIn, testApp, tokenFrom, uniqueEmail } from './helpers/app.js'
import { cameFrom } from '../services/accounts.js'

test('nothing under /api works without signing in', async () => {
  const { app } = await testApp()
  for (const url of ['/api/state', '/api/me', '/api/games', '/api/settings', '/api/account/export']) {
    assert.equal((await app.inject({ url })).statusCode, 401, url)
  }
  assert.equal((await app.inject({ method: 'POST', url: '/api/sync' })).statusCode, 401)
})

test('an emailed link signs in, then consent and a username are needed before the app opens', async () => {
  const ctx = await testApp()
  const email = uniqueEmail()
  const c = client(ctx.app)
  const asked = await c.post('/auth/magic', { email: email.toUpperCase() })
  assert.equal(asked.statusCode, 200)
  assert.equal(ctx.mail.at(-1).to, email, 'addresses are stored lower-cased')
  const token = tokenFrom(ctx.mail.at(-1))

  // The link opens a page with a button; only the button's request uses the token, so a mail scanner changes nothing.
  assert.deepEqual((await client(ctx.app).get('/app')).headers.location, '/login', 'the app sends a stranger to sign-in')
  const opened = await c.get(`/login/link?token=${token}`)
  assert.equal(opened.statusCode, 200)
  assert.match(opened.body, /<form class="stack" method="post" action="\/login\/link">/)
  assert.match(opened.body, new RegExp(`name="token" value="${token}"`))
  assert.match(opened.body, /name="remember"/)
  const used = await c.form('/login/link', { token })
  assert.deepEqual([used.statusCode, used.headers.location], [303, '/app'])
  const again = await client(ctx.app).form('/login/link', { token })
  assert.equal(again.statusCode, 400, 'a link works once')
  assert.match(again.body, /That link did not work/)
  assert.equal(again.cookies.length, 0)

  let me = (await c.get('/api/me')).json()
  assert.deepEqual([me.email, me.needsConsent, me.username, me.methods], [email, true, null, ['email']])
  const early = await c.get('/api/state')
  assert.deepEqual([early.statusCode, early.json().needsConsent], [403, true])

  // Until the terms are accepted, the app leads to the page that asks.
  assert.equal((await c.get('/app')).headers.location, '/welcome')
  const terms = await c.get('/welcome')
  assert.match(terms.body, /Before you start/)
  assert.match(terms.body, new RegExp(`Signed in as ${email}`))
  assert.equal(terms.headers['cache-control'], 'no-store')
  const refused = await c.form('/welcome/consent', { age: 'on' })
  assert.equal(refused.statusCode, 400)
  assert.match(refused.body, /Confirm your age and accept the terms/)
  assert.equal((await c.form('/welcome/accounts', { chesscom: 'somebody' })).headers.location, '/welcome', 'no username before the terms')
  const accepted = await c.form('/welcome/consent', { age: 'on', terms: 'on' })
  assert.deepEqual([accepted.statusCode, accepted.headers.location], [303, '/welcome'])
  const noName = await c.get('/api/state')
  assert.deepEqual([noName.statusCode, noName.json().needsUsername], [409, true])

  // Then the same address asks where they play.
  assert.equal((await c.get('/app')).headers.location, '/welcome')
  assert.match((await c.get('/welcome')).body, /Where do you play\?/)
  const none = await c.form('/welcome/accounts', { chesscom: '', lichess: '' })
  assert.equal(none.statusCode, 400)
  assert.match(none.body, /One is enough/)
  const bad = await c.form('/welcome/accounts', { chesscom: 'not a name' })
  assert.equal(bad.statusCode, 400)
  assert.match(bad.body, /id="welcome-username-chesscom" name="chesscom" type="text" value="not a name"/, 'what was typed is still in the form')
  const named = await c.form('/welcome/accounts', { chesscom: ' somebody ', lichess: '' })
  assert.deepEqual([named.statusCode, named.headers.location], [303, '/app'])
  const page = await c.get('/app')
  assert.equal(page.statusCode, 200)
  assert.match(page.body, /<cb-app>/)
  assert.equal((await c.get('/welcome')).headers.location, '/app', 'there is nothing left to set up')
  assert.equal((await c.get('/login')).headers.location, '/app')
  const state = await c.get('/api/state')
  assert.equal(state.statusCode, 200)
  assert.equal(state.json().accounts, 'somebody on chess.com')
  me = (await c.get('/api/me')).json()
  assert.deepEqual([me.needsConsent, me.username, me.marketing], [false, 'somebody on chess.com', false])

  await c.post('/auth/logout')
  assert.equal((await c.get('/api/me')).statusCode, 401)
})

/** Sign in by emailed link, returning the client and the cookie the server set. */
async function linkSignIn(ctx, body = {}) {
  const email = uniqueEmail('remember')
  const c = client(ctx.app)
  await c.post('/auth/magic', { email })
  const res = await c.form('/login/link', { token: tokenFrom(ctx.mail.at(-1)), ...body })
  assert.equal(res.statusCode, 303)
  const session = async () => (await ctx.pool.query(
    `select s.remember, extract(epoch from s.expires_at - now()) / 3600 as hours from sessions s join users u on u.id = s.user_id where u.email = $1`, [email])).rows[0]
  const age = (interval) => ctx.pool.query(
    `update sessions set last_seen_at = now() - $2::interval where user_id = (select id from users where email = $1)`, [email, interval])
  return { c, cookie: res.cookies.find((k) => k.name === 'cb_sid'), session, age }
}

test('a sign-in is not remembered unless asked: the cookie goes with the browser and the session lasts a day unused', async () => {
  const ctx = await testApp()
  for (const body of [{}, { remember: 'yes' }, { remember: 'false' }]) {
    const { c, cookie, session, age } = await linkSignIn(ctx, body)
    assert.equal(cookie.maxAge, undefined, 'a cookie with no lifetime ends with the browser')
    assert.equal(cookie.expires, undefined)
    let s = await session()
    assert.equal(s.remember, false)
    assert.ok(s.hours > 23 && s.hours <= 24)

    await ctx.pool.query(`update sessions set expires_at = now() + interval '2 hours' where remember = false and last_seen_at > now() - interval '1 minute'`)
    await age('2 hours')
    const res = await c.get('/api/me')
    assert.equal(res.statusCode, 200)
    assert.equal(res.cookies.find((k) => k.name === 'cb_sid'), undefined, 'the cookie is not made to last')
    s = await session()
    assert.ok(s.hours > 23 && s.hours <= 24, 'using it gives it another day')
  }
})

test('a remembered sign-in lasts 30 days from its last use, cookie included', async () => {
  const ctx = await testApp()
  const { c, cookie, session, age } = await linkSignIn(ctx, { remember: 'on' })
  assert.equal(cookie.maxAge, 30 * 86400)
  assert.equal((await session()).remember, true)

  const soon = await c.get('/api/me')
  assert.equal(soon.cookies.length, 0, 'nothing is re-sent within the day')

  await age('2 days')
  await ctx.pool.query(`update sessions set expires_at = now() + interval '28 days' where remember and last_seen_at < now() - interval '1 day'`)
  const sid = c.jar.get('cb_sid')
  const later = await c.get('/api/me')
  assert.equal(later.statusCode, 200)
  const again = later.cookies.find((k) => k.name === 'cb_sid')
  assert.deepEqual([again.value, again.maxAge, again.httpOnly, again.sameSite], [sid, 30 * 86400, true, 'Lax'], 'the same cookie, for another 30 days')
  const s = await session()
  assert.ok(s.hours > 29 * 24 && s.hours <= 30 * 24)
})

test('the link to confirm a new address is told apart from a sign-in link', async () => {
  const ctx = await testApp()
  const c = await signIn(ctx)
  assert.match(ctx.mail.at(-1).text, /\/login\/link\?token=/)
  const res = await c.post('/api/account/email', { email: uniqueEmail('new') })
  assert.equal(res.statusCode, 200)
  assert.match(ctx.mail.at(-1).text, /\/login\/confirm\?token=/)
  // Only a sign-in link's page offers to remember the browser.
  const opened = await client(ctx.app).get(`/login/confirm?token=${tokenFrom(ctx.mail.at(-1))}`)
  assert.match(opened.body, /name="token"/)
  assert.doesNotMatch(opened.body, /name="remember"/)
  assert.equal((await client(ctx.app).get('/login/link?token=<b>')).statusCode, 400)
})

test('session and token values are stored only as hashes', async () => {
  const ctx = await testApp()
  const c = await signIn(ctx, uniqueEmail(), { ready: false })
  const sid = c.jar.get('cb_sid')
  const { rows } = await ctx.pool.query('select id_hash from sessions where user_id = $1', [c.userId])
  assert.equal(rows.length, 1)
  assert.notEqual(rows[0].id_hash, sid)
  const token = tokenFrom(ctx.mail.at(-1))
  assert.equal((await ctx.pool.query('select 1 from login_tokens where token_hash = $1', [token])).rowCount, 0)
})

test('one address can only ask for a few links at a time', async () => {
  const ctx = await testApp()
  const email = uniqueEmail()
  for (let i = 0; i < 5; i++) {
    assert.equal((await ctx.app.inject({ method: 'POST', url: '/auth/magic', payload: { email }, remoteAddress: `10.0.0.${i}` })).statusCode, 200)
  }
  assert.equal(ctx.mail.filter((m) => m.to === email).length, 3)
  assert.equal((await ctx.app.inject({ method: 'POST', url: '/auth/magic', payload: { email: 'nope' } })).statusCode, 400)
})

/** Stands in for Google and GitHub. `profiles` maps an access code to what the provider would say. */
function fakeProviders(profiles) {
  const seen = []
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
  const impl = async (url, opts = {}) => {
    seen.push({ url, opts })
    if (url.endsWith('/token') || url.endsWith('/access_token')) {
      const code = new URLSearchParams(opts.body).get('code')
      return profiles[code] ? json({ access_token: code }) : json({ error: 'bad_verification_code' }, 400)
    }
    const p = profiles[opts.headers.Authorization.replace('Bearer ', '')]
    if (url.includes('googleapis.com')) return json({ sub: p.sub, email: p.email, email_verified: p.verified })
    if (url.endsWith('/user')) return json({ id: p.sub })
    if (url.endsWith('/user/emails')) return json([{ email: 'other@example.com', primary: false, verified: true }, { email: p.email, primary: true, verified: p.verified }])
    throw new Error(`unexpected ${url}`)
  }
  return { impl, seen }
}

async function oauth(c, provider, code) {
  const start = await c.get(`/auth/${provider}/start`)
  assert.equal(start.statusCode, 302)
  const to = new URL(start.headers.location)
  return { to, back: await c.get(`/auth/${provider}/callback?code=${code}&state=${to.searchParams.get('state')}`) }
}

test('Google and GitHub sign in by verified email, and the same email is the same account', async () => {
  const email = uniqueEmail('linked')
  const providers = fakeProviders({ gcode: { sub: `g-${email}`, email, verified: true }, hcode: { sub: `h-${email}`, email: email.toUpperCase(), verified: true } })
  const ctx = await testApp({ fetchImpl: providers.impl })

  const g = client(ctx.app)
  const { to, back } = await oauth(g, 'google', 'gcode')
  assert.equal(to.origin + to.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
  assert.equal(to.searchParams.get('scope'), 'openid email')
  assert.equal(to.searchParams.get('redirect_uri'), 'http://localhost:3210/auth/google/callback')
  assert.equal(to.searchParams.get('code_challenge_method'), 'S256')
  assert.deepEqual([back.statusCode, back.headers.location], [302, '/app'])
  const sent = new URLSearchParams(providers.seen.find((s) => s.url.endsWith('/token')).opts.body)
  assert.ok(sent.get('code_verifier'), 'the PKCE verifier goes with the code')
  assert.equal((await g.get('/api/me')).json().email, email)

  const h = client(ctx.app)
  const gh = await oauth(h, 'github', 'hcode')
  assert.equal(gh.to.searchParams.get('scope'), 'user:email')
  assert.equal(gh.back.headers.location, '/app')

  const m = await signIn(ctx, email, { ready: false })
  const me = (await m.get('/api/me')).json()
  assert.deepEqual(me.methods, ['google', 'github', 'email'])
  assert.equal((await ctx.pool.query('select count(*)::int as n from users where email = $1', [email])).rows[0].n, 1)
})

test('sign-in is refused without a verified email, a matching state, or a good code', async () => {
  const email = uniqueEmail('unverified')
  const providers = fakeProviders({ gcode: { sub: `g-${email}`, email, verified: false }, hcode: { sub: `h-${email}`, email, verified: false } })
  const ctx = await testApp({ fetchImpl: providers.impl })

  for (const [provider, code] of [['google', 'gcode'], ['github', 'hcode']]) {
    const c = client(ctx.app)
    const { back } = await oauth(c, provider, code)
    assert.equal(back.headers.location, '/login?error=no-email', provider)
    assert.equal((await c.get('/api/me')).statusCode, 401)
  }
  assert.equal((await ctx.pool.query('select 1 from users where email = $1', [email])).rowCount, 0, 'no account is created')

  const c = client(ctx.app)
  await c.get('/auth/google/start')
  assert.equal((await c.get('/auth/google/callback?code=gcode&state=forged')).headers.location, '/login?error=expired')
  assert.equal((await oauth(client(ctx.app), 'google', 'wrong')).back.headers.location, '/login?error=provider')
  assert.equal((await client(ctx.app).get('/auth/google/callback?code=gcode&state=x')).headers.location, '/login?error=expired', 'no attempt cookie')
})

test('only configured providers are offered', async () => {
  const { app } = await testApp({ env: { GITHUB_CLIENT_ID: '', GITHUB_CLIENT_SECRET: '' } })
  const { body } = await app.inject({ url: '/login' })
  assert.deepEqual([...body.matchAll(/href="\/auth\/(\w+)\/start">Continue with ([^<]+)</g)].map((m) => [m[1], m[2]]), [['google', 'Google']])
  assert.match(body, /<form class="stack" method="post" action="\/login">/)
  // A sign-in that failed comes back to the page with the reason.
  assert.match((await app.inject({ url: '/login?error=expired' })).body, /That sign-in attempt timed out/)
  assert.doesNotMatch((await app.inject({ url: '/login?error=<script>' })).body, /role="alert"/)
  assert.equal((await app.inject({ url: '/auth/github/start' })).statusCode, 404)
})

/** Give a user a parked 1.d4 mission to resume, as a lapsed membership can leave behind. */
async function parkQp(ctx, c) {
  await c.get('/api/state')
  const store = ctx.app.ctx.store.forUser(c.userId)
  const p = await store.loadProgress()
  p.missions.qp = { status: 'parked', side: 'w', startedAt: p.createdAt, since: p.createdAt, games: [] }
  await store.saveProgress(p)
}

test('each user sees only their own progress', async () => {
  const ctx = await testApp()
  const a = await signIn(ctx, uniqueEmail('a'), { username: 'alice' })
  const b = await signIn(ctx, uniqueEmail('b'), { username: 'bob' })
  assert.equal((await a.get('/api/state')).json().accounts, 'alice on chess.com')
  assert.equal((await b.get('/api/state')).json().accounts, 'bob on chess.com')
  await parkQp(ctx, a)
  assert.equal((await a.post('/api/missions/switch', { id: 'qp' })).statusCode, 200)
  assert.equal((await a.get('/api/state')).json().missions.w.active.id, 'qp')
  assert.equal((await b.get('/api/state')).json().missions.w.active.id, 'kp')
})

test('requests that change something are refused from another site', async () => {
  const ctx = await testApp()
  const c = await signIn(ctx)
  await parkQp(ctx, c)
  const evil = await c.request('POST', '/api/missions/switch', { id: 'qp' }, { origin: 'https://evil.example' })
  assert.equal(evil.statusCode, 403)
  const own = await c.request('POST', '/api/missions/switch', { id: 'qp' }, { origin: 'http://localhost:3210' })
  assert.equal(own.statusCode, 200)
})

// ---- The other providers: each differs from Google in some way worth pinning down.

const ALL_PROVIDERS = {
  MICROSOFT_CLIENT_ID: 'ms-id', MICROSOFT_CLIENT_SECRET: 'ms-secret',
  FACEBOOK_CLIENT_ID: 'fb-id', FACEBOOK_CLIENT_SECRET: 'fb-secret',
  LINKEDIN_CLIENT_ID: 'li-id', LINKEDIN_CLIENT_SECRET: 'li-secret',
  X_CLIENT_ID: 'x-id', X_CLIENT_SECRET: 'x-secret',
  LICHESS_CLIENT_ID: 'rankandfile.test',
  CHESSCOM_CLIENT_ID: 'cc-id',
}
const idToken = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

/** Answers the token request with `tokens` and any other request by the last part of its address. */
function fakeProvider(tokens, pages = {}) {
  const seen = []
  const impl = async (url, opts = {}) => {
    seen.push({ url, opts, body: new URLSearchParams(opts.body) })
    if (opts.method === 'POST') return { ok: true, status: 200, json: async () => ({ access_token: 'at', ...tokens }) }
    const page = pages[new URL(url).pathname.split('/').at(-1)]
    if (!page) throw new Error(`unexpected ${url}`)
    assert.equal(opts.headers.Authorization, 'Bearer at')
    return { ok: true, status: 200, json: async () => page }
  }
  return { impl, seen }
}

/** Sign in with one provider and return where the user was sent, what was posted for the token, and who they are now. */
async function signInWith(provider, fake, env = ALL_PROVIDERS) {
  const ctx = await testApp({ env, fetchImpl: fake.impl })
  const c = client(ctx.app)
  const { to, back } = await oauth(c, provider, 'the-code')
  const me = await c.get('/api/me')
  return { ctx, c, to, back, token: fake.seen[0], email: me.statusCode === 200 ? me.json().email : null }
}

test('every provider is offered once its settings are present, in the listed order', async () => {
  const { app } = await testApp({ env: { ...ALL_PROVIDERS, APPLE_CLIENT_ID: 'a', APPLE_TEAM_ID: 't', APPLE_KEY_ID: 'k', APPLE_PRIVATE_KEY: 'p' } })
  assert.deepEqual([...(await app.inject({ url: '/login' })).body.matchAll(/href="\/auth\/(\w+)\/start"/g)].map((m) => m[1]),
    ['chesscom', 'lichess', 'google', 'apple', 'microsoft', 'facebook', 'github', 'linkedin', 'x'])
  // Apple needs all four of its values.
  const partial = await testApp({ env: { APPLE_CLIENT_ID: 'a', APPLE_TEAM_ID: 't' } })
  assert.equal((await partial.app.inject({ url: '/auth/apple/start' })).statusCode, 404)
})

test('Microsoft counts an email as verified only when the domain owner is', async () => {
  const email = uniqueEmail('ms')
  const ok = await signInWith('microsoft', fakeProvider({ id_token: idToken({ aud: 'ms-id', sub: `ms-${email}`, email, xms_edov: true }) }))
  assert.equal(ok.to.searchParams.get('scope'), 'openid email')
  assert.equal(ok.token.body.get('client_secret'), 'ms-secret')
  assert.equal(ok.email, email)

  const other = uniqueEmail('ms')
  const unverified = await signInWith('microsoft', fakeProvider({ id_token: idToken({ aud: 'ms-id', sub: `ms-${other}`, email: other }) }))
  assert.equal(unverified.back.headers.location, '/login?error=no-email')
  const stolen = await signInWith('microsoft', fakeProvider({ id_token: idToken({ aud: 'another-app', sub: 's', email: other, xms_edov: true }) }))
  assert.equal(stolen.back.headers.location, '/login?error=provider', 'an ID token made for another app is refused')
  const none = await signInWith('microsoft', fakeProvider({}))
  assert.equal(none.back.headers.location, '/login?error=provider', 'no ID token')
})

test('Chess.com signs in from the ID token, with or without a secret', async () => {
  const email = uniqueEmail('cc')
  const tokens = { id_token: idToken({ aud: 'cc-id', sub: `cc-${email}`, email, email_verified: true }) }
  const r = await signInWith('chesscom', fakeProvider(tokens))
  assert.equal(r.to.origin + r.to.pathname, 'https://oauth.chess.com/authorize')
  assert.equal(r.to.searchParams.get('redirect_uri'), 'http://localhost:3210/auth/chesscom/callback')
  assert.equal(r.token.url, 'https://oauth.chess.com/token')
  assert.equal(r.token.body.has('client_secret'), false)
  assert.ok(r.token.body.get('code_verifier'))
  assert.equal(r.email, email)
  assert.equal(r.to.searchParams.get('scope'), 'openid profile email')
  const me = (await r.c.get('/api/me')).json()
  assert.deepEqual(me.methods, ['chesscom'])
  assert.deepEqual(me.usernames, { chesscom: '', lichess: '' }, 'no username in the token, so it is still asked for')

  const withSecret = await signInWith('chesscom', fakeProvider(tokens), { ...ALL_PROVIDERS, CHESSCOM_CLIENT_SECRET: 'cc-secret' })
  assert.equal(withSecret.token.body.get('client_secret'), 'cc-secret')
})

test('Lichess signs in with PKCE alone', async () => {
  const email = uniqueEmail('li')
  const r = await signInWith('lichess', fakeProvider({}, { account: { id: `li-${email}` }, email: { email } }))
  assert.equal(r.to.origin + r.to.pathname, 'https://lichess.org/oauth')
  assert.equal(r.to.searchParams.get('client_id'), 'rankandfile.test')
  assert.equal(r.to.searchParams.get('scope'), 'email:read')
  assert.equal(r.token.body.has('client_secret'), false)
  assert.ok(r.token.body.get('code_verifier'))
  assert.equal(r.email, email)
})

test('signing in with chess.com or Lichess gives the username to follow there, and never replaces one', async () => {
  const email = uniqueEmail('player')
  const signedIn = async (provider, fake) => {
    const { c } = await signInWith(provider, fake)
    return (await c.get('/api/me')).json()
  }
  let me = await signedIn('lichess', fakeProvider({}, { account: { id: `l-${email}`, username: 'DBuck' }, email: { email } }))
  assert.deepEqual(me.usernames, { chesscom: '', lichess: 'DBuck' })
  assert.equal(me.username, 'DBuck on lichess.org', 'so the app does not ask where they play')

  // The same person, later, with chess.com: that username joins the first.
  me = await signedIn('chesscom', fakeProvider({ id_token: idToken({ aud: 'cc-id', sub: `cc-${email}`, email, email_verified: true, preferred_username: 'donovan' }) }))
  assert.deepEqual(me.usernames, { chesscom: 'donovan', lichess: 'DBuck' })

  // A username already there stays, whichever account they sign in with next.
  me = await signedIn('lichess', fakeProvider({}, { account: { id: `l2-${email}`, username: 'SomeoneElse' }, email: { email } }))
  assert.deepEqual(me.usernames, { chesscom: 'donovan', lichess: 'DBuck' })
})

test('LinkedIn is sent no PKCE values', async () => {
  const email = uniqueEmail('in')
  const r = await signInWith('linkedin', fakeProvider({}, { userinfo: { sub: `in-${email}`, email, email_verified: true } }))
  assert.equal(r.to.searchParams.has('code_challenge'), false)
  assert.ok(r.to.searchParams.get('state'))
  assert.equal(r.token.url, 'https://www.linkedin.com/oauth/v2/accessToken')
  assert.equal(r.token.body.has('code_verifier'), false)
  assert.equal(r.token.body.get('client_secret'), 'li-secret')
  assert.equal(r.email, email)

  const other = uniqueEmail('in')
  const unverified = await signInWith('linkedin', fakeProvider({}, { userinfo: { sub: `in-${other}`, email: other, email_verified: false } }))
  assert.equal(unverified.back.headers.location, '/login?error=no-email')
})

test('X gets the client id and secret in a header, and gives a confirmed email or none', async () => {
  const email = uniqueEmail('x')
  const fake = fakeProvider({}, { me: { data: { id: `x-${email}`, confirmed_email: email } } })
  const r = await signInWith('x', fake)
  assert.equal(r.to.searchParams.get('scope'), 'users.read tweet.read users.email')
  assert.equal(r.token.opts.headers.Authorization, `Basic ${Buffer.from('x-id:x-secret').toString('base64')}`)
  assert.equal(r.token.body.has('client_id'), false)
  assert.equal(r.token.body.has('client_secret'), false)
  assert.ok(r.token.body.get('code_verifier'))
  assert.ok(fake.seen.some((q) => q.url.endsWith('/2/users/me?user.fields=confirmed_email')))
  assert.equal(r.email, email)

  const none = await signInWith('x', fakeProvider({}, { me: { data: { id: 'x-nobody' } } }))
  assert.equal(none.back.headers.location, '/login?error=no-email')
})

test('Facebook takes an address that arrives as confirmed', async () => {
  const email = uniqueEmail('fb')
  const r = await signInWith('facebook', fakeProvider({}, { me: { id: `fb-${email}`, email } }))
  assert.equal(r.to.searchParams.get('scope'), 'email')
  assert.equal(r.email, email)
  const none = await signInWith('facebook', fakeProvider({}, { me: { id: 'fb-nobody' } }))
  assert.equal(none.back.headers.location, '/login?error=no-email')
})

test('Apple gets a secret signed with the key, and its form POST is handed on to the usual callback', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  const email = uniqueEmail('apple')
  const fake = fakeProvider({ id_token: idToken({ aud: 'com.example.web', sub: `a-${email}`, email, email_verified: 'true' }) })
  const env = { APPLE_CLIENT_ID: 'com.example.web', APPLE_TEAM_ID: 'TEAM', APPLE_KEY_ID: 'KEY', APPLE_PRIVATE_KEY: pem.replace(/\n/g, '\\n') }
  const ctx = await testApp({ env, fetchImpl: fake.impl })
  const c = client(ctx.app)

  const to = new URL((await c.get('/auth/apple/start')).headers.location)
  assert.equal(to.searchParams.get('response_mode'), 'form_post')
  const state = to.searchParams.get('state')

  // Apple's POST comes from its own site, without our cookies.
  const posted = await ctx.app.inject({
    method: 'POST', url: '/auth/apple/callback', payload: new URLSearchParams({ code: 'the-code', state }).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://appleid.apple.com' },
  })
  assert.equal(posted.statusCode, 200)
  const next = posted.body.match(/url=([^"]+)"/)[1].replaceAll('&amp;', '&')
  assert.equal(next, `/auth/apple/callback?code=the-code&state=${state}`)
  assert.equal((await c.get(next)).headers.location, '/app')
  assert.equal((await c.get('/api/me')).json().email, email)

  const [head, claims, signature] = fake.seen[0].body.get('client_secret').split('.')
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { alg: 'ES256', kid: 'KEY' })
  const said = JSON.parse(Buffer.from(claims, 'base64url'))
  assert.deepEqual([said.iss, said.sub, said.aud], ['TEAM', 'com.example.web', 'https://appleid.apple.com'])
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')))

  // The POST is for Apple alone, and other sites still cannot post anywhere else.
  const form = { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' }
  assert.equal((await ctx.app.inject({ method: 'POST', url: '/auth/google/callback', payload: 'code=x', headers: form })).statusCode, 404)
  assert.equal((await ctx.app.inject({ method: 'POST', url: '/auth/logout', headers: { origin: 'https://evil.example' } })).statusCode, 403)
})

test('the privacy policy names the providers that are switched on', async () => {
  const { app } = await testApp({ env: ALL_PROVIDERS })
  const page = (await app.inject({ url: '/privacy' })).body
  assert.match(page, /Chess\.com, lichess\.org, Google, Microsoft, Facebook, GitHub, LinkedIn or X/)
  assert.doesNotMatch(page, /<b>Apple<\/b>/)
  const bare = await testApp({ env: { GOOGLE_CLIENT_ID: '', GITHUB_CLIENT_ID: '' } })
  assert.doesNotMatch((await bare.app.inject({ url: '/privacy' })).body, /GitHub/)
  assert.match((await bare.app.inject({ url: '/terms' })).body, /You sign in with a link sent to your email;/)
})

test('where a sign-up came from is read from the landing page address, and nothing else', () => {
  assert.deepEqual(cameFrom('/lp/early-beta?utm_source=meta&utm_medium=paid-social&utm_campaign=early-beta&utm_content=no-memorizing&fbclid=abc'),
    { landing: '/lp/early-beta', source: 'meta', medium: 'paid-social', campaign: 'early-beta', ad: 'no-memorizing' })
  assert.deepEqual(cameFrom('/lp/early-beta'), { landing: '/lp/early-beta' }, 'a visit no ad led to still names the page')
  assert.deepEqual(cameFrom(`/lp/early-beta?utm_source=<script>&utm_campaign=${'x'.repeat(300)}`), { landing: '/lp/early-beta', source: 'script', campaign: 'x'.repeat(100) })
  for (const page of [undefined, 42, '', '/app?utm_source=meta', 'https://elsewhere.example/pricing?utm_source=meta', `/lp/early-beta?${'a'.repeat(2000)}`]) {
    assert.equal(cameFrom(page), null)
  }
})

test('an account created from a landing page records the ad that led there, once', async () => {
  const ctx = await testApp()
  const from = async (email) => (await ctx.pool.query('select came_from from users where email = $1', [email])).rows[0].came_from
  const arrive = async (email, page) => {
    const c = client(ctx.app)
    await c.post('/auth/magic', { email, page })
    // The link may be opened in another browser: what it carries is all there is.
    const other = client(ctx.app)
    assert.equal((await other.form('/login/link', { token: tokenFrom(ctx.mail.at(-1)) })).statusCode, 303)
    return other
  }
  const email = uniqueEmail('ad')
  const c = await arrive(email, '/lp/early-beta?utm_source=google&utm_medium=display&utm_campaign=early-beta&utm_content=beta-price')
  const first = { landing: '/lp/early-beta', source: 'google', medium: 'display', campaign: 'early-beta', ad: 'beta-price' }
  assert.deepEqual(await from(email), first)
  assert.deepEqual((await c.get('/api/account/export')).json().account.came_from, first, 'and it is part of their data')

  await arrive(email, '/lp/early-beta?utm_source=meta&utm_campaign=later')
  assert.deepEqual(await from(email), first, 'a later ad does not rewrite how they first arrived')

  const plain = uniqueEmail('plain')
  await arrive(plain, undefined)
  assert.equal(await from(plain), null, 'signing in from the app records nothing')
})
