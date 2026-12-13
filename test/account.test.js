import test from 'node:test'
import assert from 'node:assert/strict'
import { POLICY_VERSION } from '../services/accounts.js'
import { client, signIn, testApp, tokenFrom, uniqueEmail } from './helpers/app.js'
import { setEarlyPlaces } from './helpers/db.js'

const consents = async (ctx, userId) =>
  (await ctx.pool.query('select kind, granted, version, source from consents where user_id = $1 order by id', [userId])).rows

test('consent is recorded with its version, and marketing is off unless chosen', async () => {
  const ctx = await testApp()
  const no = await signIn(ctx, uniqueEmail(), { marketing: false })
  assert.deepEqual(await consents(ctx, no.userId), [
    { kind: 'age', granted: true, version: POLICY_VERSION, source: 'signup' },
    { kind: 'terms', granted: true, version: POLICY_VERSION, source: 'signup' },
    { kind: 'marketing', granted: false, version: POLICY_VERSION, source: 'signup' },
  ])
  assert.equal((await no.get('/api/me')).json().marketing, false)

  const yes = await signIn(ctx, uniqueEmail(), { marketing: true })
  assert.equal((await yes.get('/api/me')).json().marketing, true)
})

test('marketing can be withdrawn in Settings or by the unsubscribe link, and each change is logged', async () => {
  const ctx = await testApp()
  const c = await signIn(ctx, uniqueEmail(), { marketing: true })
  await c.put('/api/account/marketing', { on: false })
  await c.put('/api/account/marketing', { on: false })
  await c.put('/api/account/marketing', { on: true })

  const token = ctx.app.ctx.accounts.unsubscribeToken(c.userId)
  const anon = client(ctx.app)
  assert.equal((await anon.get(`/unsubscribe?t=${token}`)).statusCode, 200)
  assert.equal((await c.get('/api/me')).json().marketing, true, 'opening the link changes nothing')
  assert.equal((await anon.post(`/unsubscribe?t=${token}`)).statusCode, 200)
  assert.equal((await c.get('/api/me')).json().marketing, false)
  assert.equal((await anon.post(`/unsubscribe?t=${token.slice(0, -2)}xx`)).statusCode, 400)

  const log = (await consents(ctx, c.userId)).filter((r) => r.kind === 'marketing').map((r) => [r.granted, r.source])
  assert.deepEqual(log, [[true, 'signup'], [false, 'settings'], [true, 'settings'], [false, 'unsubscribe_link']])
})

test('download my data returns the account, consents, progress and games of that user only', async () => {
  const ctx = await testApp()
  const c = await signIn(ctx, uniqueEmail(), { username: 'exporter' })
  await signIn(ctx, uniqueEmail(), { username: 'someone-else' })
  await ctx.app.ctx.store.forUser(c.userId).saveMonth('2026-10', [{ uuid: 'x1', end: 5, moves: ['e4'] }], null)
  const res = await c.get('/api/account/export')
  assert.match(res.headers['content-disposition'], /attachment/)
  const data = res.json()
  assert.equal(data.account.email, c.email)
  assert.equal(data.progress.settings.usernames.chesscom, 'exporter')
  assert.deepEqual(data.games.map((g) => g.uuid), ['x1'])
  assert.equal(data.consents.length, 3)
  assert.deepEqual(data.signInMethods.map((m) => m.provider), ['email'])
  assert.equal(JSON.stringify(data).includes('someone-else'), false)
})

test('deleting an account removes every row and ends the session', async () => {
  const ctx = await testApp()
  const c = await signIn(ctx)
  await c.get('/api/state')
  assert.equal((await c.del('/api/account')).statusCode, 200)
  assert.equal((await c.get('/api/me')).statusCode, 401)
  for (const table of ['progress', 'games', 'sessions', 'identities', 'consents']) {
    assert.equal((await ctx.pool.query(`select 1 from ${table} where user_id = $1`, [c.userId])).rowCount, 0, table)
  }
  assert.equal((await ctx.pool.query('select 1 from users where email = $1', [c.email])).rowCount, 0)
  assert.equal((await ctx.pool.query('select 1 from login_tokens where email = $1', [c.email])).rowCount, 0)
})

test('the email address changes only after the new one is confirmed', async () => {
  const ctx = await testApp()
  const c = await signIn(ctx)
  const other = await signIn(ctx)
  const next = uniqueEmail('new')

  assert.equal((await c.post('/api/account/email', { email: other.email })).statusCode, 200)
  assert.equal(ctx.mail.filter((m) => m.to === other.email).length, 1, 'no link goes to an address another account uses')

  assert.equal((await c.post('/api/account/email', { email: next })).statusCode, 200)
  assert.equal((await c.get('/api/me')).json().email, c.email)
  const res = await client(ctx.app).post('/auth/magic/verify', { token: tokenFrom(ctx.mail.at(-1)) })
  assert.deepEqual([res.statusCode, res.json().purpose], [200, 'change_email'])
  assert.equal((await c.get('/api/me')).json().email, next)

  const again = await signIn(ctx, next, { ready: false })
  assert.equal(again.userId, c.userId, 'the new address signs in to the same account')
})

test('cleanup removes expired sessions and accounts that never accepted the terms', async () => {
  const ctx = await testApp()
  const stale = await signIn(ctx, uniqueEmail('stale'), { ready: false })
  const fresh = await signIn(ctx, uniqueEmail('fresh'), { ready: false })
  const active = await signIn(ctx, uniqueEmail('active'))
  await ctx.pool.query(`update users set created_at = now() - interval '2 days' where id = any($1)`, [[stale.userId, active.userId]])
  await ctx.pool.query(`update sessions set expires_at = now() - interval '1 minute' where user_id = $1`, [active.userId])

  await ctx.app.ctx.accounts.cleanup()
  const left = (await ctx.pool.query('select id from users where id = any($1)', [[stale.userId, fresh.userId, active.userId]])).rows.map((r) => r.id)
  assert.deepEqual(left.sort(), [fresh.userId, active.userId].sort())
  assert.equal((await active.get('/api/me')).statusCode, 401, 'the expired session is gone')
})

test('the privacy policy and terms are public, and every page carries the security headers', async () => {
  const { app } = await testApp({ env: { OPERATOR_NAME: 'Example Chess Ltd', CONTACT_EMAIL: 'privacy@example.com' } })
  const privacy = await app.inject({ url: '/privacy' })
  assert.equal(privacy.statusCode, 200)
  assert.match(privacy.body, /Example Chess Ltd/)
  assert.match(privacy.body, /We do not sell your personal information/)
  assert.match(privacy.body, /\[data location not set\]/, 'a missing detail is shown as a gap')
  const terms = await app.inject({ url: '/terms' })
  assert.equal(terms.statusCode, 200)
  assert.match(terms.body, /\$5 a month or \$40 a year/)

  for (const res of [privacy, await app.inject({ url: '/' }), await app.inject({ url: '/app' }), await app.inject({ url: '/api/me' })]) {
    assert.match(res.headers['content-security-policy'], /default-src 'self'/)
    assert.equal(res.headers['x-frame-options'], 'DENY')
  }
  assert.equal((await app.inject({ url: '/api/me' })).headers['cache-control'], 'no-store')
  const page = (await app.inject({ url: '/app' })).body
  assert.match(page, /<cb-app>/)
  assert.equal(/(src|href)="https?:/.test(page), false, 'the page loads nothing from another site')
})

test('every page has the icons, and the share card with words to go beside it', async () => {
  const { app } = await testApp({ env: { BASE_URL: 'https://chess.example' } })
  const share = (body, name) => body.match(new RegExp(`<meta property="og:${name}" content="([^"]*)">`))?.[1]
  for (const url of ['/', '/features', '/pricing', '/privacy', '/terms', '/app']) {
    const { body } = await app.inject({ url })
    assert.match(body, /<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml">/, `${url} has the icon`)
    assert.equal(share(body, 'image'), 'https://chess.example/og.png', `${url} has the share card`)
    assert.equal(share(body, 'url'), `https://chess.example${url}`)
    assert.ok(share(body, 'title') && share(body, 'description'), `${url} has share text`)
    assert.match(body, /<meta name="twitter:card" content="summary_large_image">/)
  }
  // The home page and the app are shared with the same words; the other pages describe themselves.
  const [home, inApp, pricing] = await Promise.all(['/', '/app', '/pricing'].map(async (url) => share((await app.inject({ url })).body, 'title')))
  assert.equal(home, 'A chess repertoire that grows one opening at a time')
  assert.equal(inApp, home)
  assert.match(pricing, /^Pricing/)
  for (const file of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'og.png', 'site.webmanifest']) {
    assert.equal((await app.inject({ url: `/${file}` })).statusCode, 200, file)
  }
})

test('the early beta landing page has one form and no way out but the legal pages', async () => {
  const { app, pool } = await testApp({ env: { BASE_URL: 'https://chess.example' } })
  // Once the early places are gone the offer is no longer true, so the page gives way to pricing.
  const gone = await app.inject({ url: '/lp/early-beta' })
  assert.equal(gone.statusCode, 302)
  assert.equal(gone.headers.location, '/pricing')

  await setEarlyPlaces(pool, 0)
  const res = await app.inject({ url: '/lp/early-beta' }).finally(() => setEarlyPlaces(pool, 100))
  assert.equal(res.statusCode, 200)
  const { body } = res
  assert.match(body, /<title>Rank and File Early Beta — Chess Openings for \$2\/mo<\/title>/)
  assert.match(body, /<link rel="canonical" href="https:\/\/chess\.example\/lp\/early-beta">/)
  assert.match(body, /Join the early beta for \$2 a month instead of \$5, with your first 4 openings free\./)
  assert.match(body, /<form class="form" id="beta-form">/)
  assert.match(body, /<script src="\/lp\.js" defer><\/script>/)
  assert.equal((await app.inject({ url: '/lp.js' })).statusCode, 200)
  // Every button leads to the form, and the only links are the two legal pages.
  const links = [...body.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1])
  assert.deepEqual([...new Set(links)].sort(), ['#form', '/privacy', '/terms'])
  const data = [...body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
  assert.equal(data.find((d) => d['@type'] === 'FAQPage').mainEntity.length, 5)
  assert.doesNotMatch((await app.inject({ url: '/sitemap.xml' })).body, /early-beta/, 'a campaign page is not in the sitemap')
})

test('the how it works landing page walks through six steps and quotes the price on offer', async () => {
  const { app, pool } = await testApp({ env: { BASE_URL: 'https://chess.example' } })
  // Unlike the early beta page it makes no offer that can run out, so it stays up at the full price.
  const full = await app.inject({ url: '/lp/how-it-works' })
  assert.equal(full.statusCode, 200)
  assert.match(full.body, /<dd>\$5<small>\/month<\/small><\/dd>/)
  assert.doesNotMatch(full.body, /early price/)

  await setEarlyPlaces(pool, 0)
  const { body } = await app.inject({ url: '/lp/how-it-works' }).finally(() => setEarlyPlaces(pool, 100))
  assert.match(body, /<dd>\$2<small>\/month<\/small><\/dd>/)
  assert.match(body, /\$2 a month while the early price lasts, down from \$5/)
  assert.match(body, /<title>How Rank and File Works — Chess Openings Without Memorizing<\/title>/)
  assert.match(body, /<link rel="canonical" href="https:\/\/chess\.example\/lp\/how-it-works">/)
  assert.match(body, /if I can’t even remember what I had for lunch\?”/)
  assert.deepEqual([...body.matchAll(/<b aria-hidden="true">(\d)<\/b>/g)].map((m) => m[1]), ['1', '2', '3', '4', '5', '6'])
  assert.match(body, /<form class="form" id="beta-form">/)
  assert.match(body, /<script src="\/lp\.js" defer><\/script>/)
  // Every button leads to the form or the steps, and the only links out are the two legal pages.
  const links = [...body.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1])
  assert.deepEqual([...new Set(links)].sort(), ['#form', '#steps', '/privacy', '/terms'])
  assert.doesNotMatch((await app.inject({ url: '/sitemap.xml' })).body, /how-it-works/, 'a campaign page is not in the sitemap')

  // Its click-throughs are counted like the other landing page's.
  assert.equal((await app.inject({ method: 'POST', url: '/lp/visit', payload: { page: '/lp/how-it-works?utm_source=meta&utm_campaign=how-it-works&utm_content=lunch' } })).statusCode, 204)
})

test('the marketing site has the root, with a log in link to the app on every page', async () => {
  const { app } = await testApp({ env: { BASE_URL: 'https://chess.example' } })
  for (const url of ['/', '/features', '/pricing', '/privacy', '/terms']) {
    const res = await app.inject({ url })
    assert.equal(res.statusCode, 200, url)
    assert.match(res.body, /<a class="btn pri" href="\/app">Log in<\/a>/, `${url} has a log in button`)
    assert.match(res.body, new RegExp(`<link rel="canonical" href="https://chess.example${url}">`))
    assert.equal(/(src|<link rel="stylesheet" href)="https?:/.test(res.body), false, `${url} loads nothing from another site`)
  }
  for (const url of ['/', '/features', '/pricing']) {
    const { body } = await app.inject({ url })
    const data = [...body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
    const faq = data.find((d) => d['@type'] === 'FAQPage')
    assert.ok(faq.mainEntity.length >= 5, `${url} has questions and answers`)
    // Every answer in the data is also on the page for people to read.
    for (const q of faq.mainEntity) assert.ok(body.includes(`<h3>${q.name.replace(/&/g, '&amp;')}</h3>`), q.name)
  }
  // The publisher, the site and the app are each described once, on the home page; the other pages point at them.
  const dataOn = async (url) => [...(await app.inject({ url })).body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
  const base = 'https://chess.example'
  const home = Object.fromEntries((await dataOn('/')).map((d) => [d['@type'], d]))
  assert.deepEqual(Object.keys(home).sort(), ['FAQPage', 'Organization', 'SoftwareApplication', 'WebSite'])
  assert.equal(home.Organization['@id'], `${base}/#organization`)
  assert.equal(home.Organization.logo, `${base}/icon-512.png`)
  assert.equal(home.WebSite['@id'], `${base}/#website`)
  assert.equal(home.WebSite.publisher['@id'], home.Organization['@id'])
  assert.equal(home.SoftwareApplication['@id'], `${base}/#app`)
  assert.equal(home.SoftwareApplication.author['@id'], home.Organization['@id'])
  for (const [url, name] of [['/features', 'Features'], ['/pricing', 'Pricing']]) {
    const data = Object.fromEntries((await dataOn(url)).map((d) => [d['@type'], d]))
    assert.deepEqual(Object.keys(data).sort(), ['BreadcrumbList', 'FAQPage', 'WebPage'], url)
    assert.equal(data.WebPage['@id'], `${base}${url}`)
    assert.equal(data.WebPage.name, `${name} · Rank and File`)
    assert.ok(data.WebPage.description.length > 40, `${url} is described`)
    assert.equal(data.WebPage.about['@id'], home.SoftwareApplication['@id'])
    assert.equal(data.WebPage.isPartOf['@id'], home.WebSite['@id'])
    assert.equal(data.BreadcrumbList.itemListElement[1].item, `${base}${url}`)
  }
  // The legal pages are not described: only their place in the site.
  for (const url of ['/privacy', '/terms']) assert.deepEqual((await dataOn(url)).map((d) => d['@type']), ['BreadcrumbList'], url)
  for (const url of ['/', '/features', '/pricing']) assert.doesNotMatch(JSON.stringify(await dataOn(url)), /\[[A-Z ,]+\]/, `${url} ships no placeholder`)
  assert.match((await app.inject({ url: '/pricing' })).body, /\$5<small> a month<\/small>/)
  const robots = (await app.inject({ url: '/robots.txt' })).body
  assert.match(robots, /Sitemap: https:\/\/chess\.example\/sitemap\.xml/)
  assert.doesNotMatch(robots, /Disallow: \/app/, 'sites that unfurl links can read the app page for its share card')
  assert.match((await app.inject({ url: '/sitemap.xml' })).body, /<loc>https:\/\/chess\.example\/features<\/loc>/)
})

test('an admin can open the study page of a hidden opening without uncovering it; nobody else can', async () => {
  const admin = uniqueEmail('admin')
  const ctx = await testApp({ env: { ADMIN_ACCOUNTS: ` ${admin.toUpperCase()} , someone@example.com` } })
  const a = await signIn(ctx, admin)
  const other = await signIn(ctx)
  assert.equal((await a.get('/api/me')).json().admin, true)
  assert.equal((await other.get('/api/me')).json().admin, false)

  // Only the admin's fog tiles say which opening they are.
  const before = (await a.get('/api/state')).json()
  const tile = before.fog.find((f) => f.id === 'sicilian')
  assert.deepEqual([tile.parent, tile.side], ['kp', 'b'])
  const theirs = (await other.get('/api/state')).json()
  assert.equal(theirs.fog.some((f) => 'id' in f), false)
  assert.equal(JSON.stringify(theirs).includes('Sicilian'), false)

  const page = await a.get('/api/openings/sicilian')
  assert.equal(page.statusCode, 200)
  const o = page.json()
  assert.deepEqual([o.name, o.status, o.count, o.hiddenChildren], ['Sicilian Defense', 'hidden', 0, 0])
  assert.ok(o.blurb && o.ideas.length && o.missionGames.length === 0)
  // The openings beyond it are listed too, and open the same way, though they are not fog tiles yet.
  assert.ok(o.children.some((c) => c.id === 'sic-nf3' && c.status === 'hidden'))
  assert.equal((await a.get('/api/openings/sic-nf3')).statusCode, 200)
  // An admin cannot pick the next opening either.
  assert.equal((await a.post('/api/missions/switch', { id: 'sicilian' })).statusCode, 409)
  // Looking changes nothing.
  assert.deepEqual((await a.get('/api/state')).json().fog, before.fog)

  assert.equal((await other.get('/api/openings/sicilian')).statusCode, 404)
  assert.equal((await a.get('/api/openings/nope')).statusCode, 404)
})

test('an admin defines campaigns and sees what each landing page link brought; nobody else does', async () => {
  const admin = uniqueEmail('admin')
  const ctx = await testApp({ env: { ADMIN_ACCOUNTS: admin } })
  // The test database is shared, so the campaign tag is one no other test uses.
  const tag = `test-${Date.now()}`
  const arrive = async (ad, { consent = true } = {}) => {
    const c = client(ctx.app)
    const email = uniqueEmail('ad')
    await c.post('/auth/magic', { email, page: `/lp/early-beta?utm_source=meta&utm_medium=paid-social&utm_campaign=${tag}&utm_content=${ad}` })
    await c.post('/auth/magic/verify', { token: tokenFrom(ctx.mail.at(-1)) })
    if (consent) await c.post('/api/account/consent', { age: true, terms: true, marketing: true })
    return Object.assign(c, { email })
  }
  const member = await arrive('no-memorizing')
  await arrive('no-memorizing')
  await arrive('beta-price')
  await arrive('beta-price', { consent: false })
  await ctx.pool.query(`update users set subscription_status = 'active' where email = $1`, [member.email])
  // Each opening of the landing page is a click-through, whether or not a sign-up follows.
  const visitor = client(ctx.app)
  const open = (page) => visitor.post('/lp/visit', { page })
  for (const ad of ['no-memorizing', 'no-memorizing', 'no-memorizing', 'beta-price']) {
    assert.equal((await open(`/lp/early-beta?utm_source=meta&utm_medium=paid-social&utm_campaign=${tag}&utm_content=${ad}&fbclid=x`)).statusCode, 204)
  }
  for (const page of [`/pricing?utm_campaign=${tag}`, `/lp/elsewhere?utm_campaign=${tag}`, undefined]) assert.equal((await open(page)).statusCode, 204)
  assert.equal((await ctx.pool.query('select coalesce(sum(visits), 0)::int as n from landing_visits where campaign = $1', [tag])).rows[0].n, 4, 'only our landing pages are counted')
  // Sign-in links are limited to five a minute from one address, so one of these accounts is the outsider.
  for (const [method, url] of [['get', '/api/admin/marketing'], ['get', '/api/admin/users'], ['get', '/api/admin/marketing-list.csv'], ['post', '/api/admin/campaigns'], ['post', '/api/admin/gifts']]) {
    assert.equal((await member[method](url, { name: 'x', email: 'x@example.com' })).statusCode, 403, url)
  }

  const a = await signIn(ctx, admin)
  const mine = (view, key) => view[key].filter((r) => r.campaign === tag || r.name?.startsWith(tag))
  const before = (await a.get('/api/admin/marketing')).json()
  const row = { landing: '/lp/early-beta', source: 'meta', medium: 'paid-social', campaign: tag }
  assert.deepEqual(mine(before, 'sources').map(({ latest, ...s }) => s), [
    { ...row, ad: 'no-memorizing', signups: 2, recent: 2, members: 1, campaigns: [] },
    { ...row, ad: 'beta-price', signups: 1, recent: 1, members: 0, campaigns: [] },
  ], 'an account that has not accepted the terms is not counted')
  assert.ok(before.total >= before.sources.reduce((n, s) => n + s.signups, 0) + 1, 'the total also has accounts no landing page brought')
  assert.deepEqual(before.landings, ['/lp/early-beta', '/lp/how-it-works'])

  // A campaign with every parameter, and a broader one that leaves the ad open.
  assert.equal((await a.post('/api/admin/campaigns', { name: '', landing: '/lp/early-beta' })).statusCode, 400)
  assert.equal((await a.post('/api/admin/campaigns', { name: 'Elsewhere', landing: '/pricing' })).statusCode, 400)
  for (const bad of [{ budget: -1 }, { budget: 'lots' }, { days: 0 }, { days: 1.5 }, { starts: 'soon' }, { starts: '2026-02-30' }]) {
    assert.equal((await a.post('/api/admin/campaigns', { name: `${tag} bad`, landing: '/lp/early-beta', ...bad })).statusCode, 400, JSON.stringify(bad))
  }
  // $100 over 10 days from today: one day in, $10 is spent.
  await a.post('/api/admin/campaigns', { name: `${tag} one ad`, landing: '/lp/early-beta', source: 'meta', medium: 'paid-social', campaign: tag, ad: 'no-memorizing', budget: '100', days: '10', starts: '' })
  const after = (await a.post('/api/admin/campaigns', { name: `${tag} all of Meta`, landing: '/lp/early-beta', source: ' meta<> ', campaign: tag })).json()
  const [one, all] = mine(after, 'campaigns')
  assert.deepEqual([one.signups, one.recent, one.members], [2, 2, 1])
  assert.deepEqual([all.signups, all.recent, all.members, all.source, all.medium, all.ad], [3, 3, 1, 'meta', null, null])
  const cost = (c) => [c.clicks, c.budget, c.days, c.elapsed, c.spent, c.costPerClick, c.costPerAccount]
  assert.deepEqual(cost(one), [3, 100, 10, 1, 10, 3.33, 5])
  assert.deepEqual(cost(all).slice(0, 3).concat(cost(all).slice(4)), [4, null, null, null, null, null], 'a campaign with no budget has no costs')
  assert.equal(one.starts, (await ctx.pool.query(`select to_char(current_date, 'YYYY-MM-DD') as d`)).rows[0].d)
  assert.ok(after.clicksSince <= one.starts)
  // Changing a campaign: no length means the whole budget counts as spent; a run that is over has spent it all.
  const settings = { name: one.name, landing: one.landing, source: one.source, medium: one.medium, campaign: one.campaign, ad: one.ad }
  assert.equal((await a.put(`/api/admin/campaigns/${one.id}`, { ...settings, budget: -5 })).statusCode, 400)
  const whole = mine((await a.put(`/api/admin/campaigns/${one.id}`, { ...settings, budget: 40 })).json(), 'campaigns')[0]
  assert.deepEqual([...cost(whole).slice(0, 3), ...cost(whole).slice(4), whole.starts], [3, 40, null, 40, 13.33, 20, one.starts])
  const over = mine((await a.put(`/api/admin/campaigns/${one.id}`, { ...settings, ad: null, budget: 60, days: 5, starts: '2026-01-01' })).json(), 'campaigns')[0]
  assert.deepEqual([...cost(over), over.starts, over.ad], [4, 60, 5, 5, 60, 15, 20, '2026-01-01', null])
  const ahead = mine((await a.put(`/api/admin/campaigns/${one.id}`, { ...settings, budget: 60, days: 5, starts: '2999-01-01' })).json(), 'campaigns')[0]
  assert.deepEqual(cost(ahead), [3, 60, 5, 0, 0, 0, 0], 'a campaign that has not started has spent nothing')
  await a.put(`/api/admin/campaigns/${one.id}`, { ...settings, budget: '100', days: '10' })
  assert.equal(all.link, `http://localhost:3210/lp/early-beta?utm_source=meta&utm_campaign=${tag}`)
  assert.deepEqual(mine(after, 'sources').map((s) => s.campaigns), [[`${tag} one ad`, `${tag} all of Meta`], [`${tag} all of Meta`]])

  const removed = (await a.del(`/api/admin/campaigns/${one.id}`)).json()
  assert.deepEqual(mine(removed, 'campaigns').map((c) => c.name), [`${tag} all of Meta`])
  await a.del(`/api/admin/campaigns/${all.id}`)

  // The mailing list is what npm run marketing-list prints.
  const csv = await a.get('/api/admin/marketing-list.csv')
  assert.match(csv.headers['content-disposition'], /attachment/)
  assert.match(csv.body, /^email,unsubscribe_url\n/)
  assert.match(csv.body, new RegExp(`^${member.email},http://localhost:3210/unsubscribe\\?t=`, 'm'))
  assert.ok(removed.optedIn >= 3)
})

test('an admin sees accounts and gifts, and can gift and revoke a membership', async () => {
  const admin = uniqueEmail('admin')
  const ctx = await testApp({ env: { ADMIN_ACCOUNTS: admin } })
  const a = await signIn(ctx, admin, { username: 'the-admin' })
  const player = await signIn(ctx, uniqueEmail('player'), { username: 'a-player' })
  const lapsing = await signIn(ctx, uniqueEmail('lapsing'))
  await ctx.pool.query(`update users set subscription_status = 'active', subscription_interval = 'month', subscription_cancel_at_period_end = true,
    subscription_period_end = now() + interval '10 days' where id = $1`, [lapsing.userId])

  const view = (await a.get('/api/admin/users')).json()
  const find = (v, email) => v.users.find((u) => u.email === email)
  const p = find(view, player.email)
  assert.deepEqual([p.ready, p.plan, p.usernames.chesscom, p.cameFrom], [true, 'free', 'a-player', null])
  const l = find(view, lapsing.email)
  assert.deepEqual([l.plan, l.status, l.interval, l.cancels], ['member', 'active', 'month', true])
  assert.ok(view.summary.accounts >= 3 && view.summary.members >= 1 && view.summary.joined >= 3)
  assert.equal(view.summary.early.of, 100)

  // A gift to someone with no account waits; a second one queues behind it, and the email says so.
  const stranger = uniqueEmail('stranger')
  assert.equal((await a.post('/api/admin/gifts', { email: 'nope', days: 30 })).statusCode, 400)
  assert.equal((await a.post('/api/admin/gifts', { email: stranger, days: 0 })).statusCode, 400)
  const first = (await a.post('/api/admin/gifts', { email: stranger.toUpperCase(), days: 30, note: 'tester' })).json()
  assert.deepEqual(first.gift, { email: stranger, days: 30, queued: false, emailed: true, problem: null })
  assert.equal(ctx.mail.at(-1).to, stranger)
  assert.match(ctx.mail.at(-1).subject, /gifted/)
  const sent = ctx.mail.length
  const second = (await a.post('/api/admin/gifts', { email: stranger, days: 60, notify: false })).json()
  assert.deepEqual([second.gift.queued, second.gift.emailed, ctx.mail.length], [true, false, sent])
  const theirs = second.gifts.filter((g) => g.email === stranger)
  assert.deepEqual(theirs.map((g) => [g.days, g.status, g.note]), [[60, 'waiting', null], [30, 'waiting', 'tester']], 'newest first')

  // A gift to an account starts when its owner next uses the app.
  await a.post('/api/admin/gifts', { email: player.email, days: 90, notify: false })
  await player.get('/api/me')
  const gifted = (await a.get('/api/admin/users')).json()
  assert.equal(find(gifted, player.email).plan, 'gift')
  assert.equal(gifted.gifts.find((g) => g.email === player.email).status, 'active')

  const revoked = (await a.post('/api/admin/gifts/revoke', { email: stranger })).json()
  assert.equal(revoked.revoked, 2)
  assert.deepEqual(revoked.gifts.filter((g) => g.email === stranger).map((g) => g.status), ['revoked', 'revoked'])
  assert.equal((await a.post('/api/admin/gifts/revoke', { email: stranger })).json().revoked, 0)
})
