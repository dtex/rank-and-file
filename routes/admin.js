// The admin screens, Marketing and Users, for the addresses in ADMIN_ACCOUNTS only. Unlike the rest of
// the app, these read across accounts and show other people's addresses and usernames. They are pages
// written here, with plain forms and links; public/admin.js only adds the buttons that copy a link.
import { addCampaign, changeCampaign, giveGift, marketingCsv, marketingList, marketingView, removeCampaign, revokeGift, usersView } from '../services/admin.js'
import { normalizeEmail } from '../services/accounts.js'
import { ADMIN_PATH, APP_PATH, LOGIN_PATH, WELCOME_PATH, adminPage, esc, gatePage, parseForms, sendPage } from '../services/site.js'
import { SITES, SITE_IDS } from '../services/sites.js'

const USERS_PATH = `${ADMIN_PATH}/users`
const SECTIONS = [[ADMIN_PATH, 'Marketing'], [USERS_PATH, 'Users']]
/** What a link to a landing page can carry: the key it is kept under, its label, and its name on the address. */
const PARAMS = [['source', 'Source', 'utm_source'], ['medium', 'Medium', 'utm_medium'], ['campaign', 'Campaign tag', 'utm_campaign'], ['ad', 'Ad', 'utm_content']]
const PROFILE = { chesscom: 'https://www.chess.com/member/', lichess: 'https://lichess.org/@/' }
/** A notice shown once, on the page a form leads back to. */
const FLASH_COOKIE = 'cb_flash'

const dash = '<span class="muted">–</span>'
const cell = (v) => (v ? esc(v) : dash)
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const money = (n) => (n == null ? dash : dollars.format(n))
/** A moment as a day, "Dec 1", by the server's clock. */
const day = (unix) => new Date(unix * 1000).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
/** A campaign's start, kept as 2026-12-01, written the same way. */
const dayOf = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const tick = (on) => (on ? ' checked' : '')

function ago(unix) {
  const s = Math.max(0, Date.now() / 1000 - unix)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

/** A button that posts to `action` on its own, set as a link in a line of text. */
const post = (action, label, fields = {}) => `<form class="inline" method="post" action="${esc(action)}">${
  Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${name}" value="${esc(value)}">`).join('')}<button class="link">${label}</button></form>`

// ── marketing ────────────────────────────────────────────────────────────────────────────────

const blankCampaign = (landing = '') => ({ id: null, name: '', landing, source: '', medium: '', campaign: '', ad: '', budget: '', starts: '', days: '' })
/** A campaign, or what a form sent, as the form's fields: every one a string, empty where nothing is set. */
const campaignForm = (from, id = null) => ({ ...Object.fromEntries(Object.keys(blankCampaign()).map((key) => [key, String(from[key] ?? '')])), id })

/** A campaign's budget and run in a line, with what has been spent so far. */
function budgetLine(c) {
  if (c.budget == null) return c.days ? `${plural(c.days, 'day')} from ${dayOf(c.starts)}, no budget` : ''
  if (!c.days) return `${dollars.format(c.budget)} budget`
  const state = c.elapsed >= c.days ? 'finished' : c.elapsed ? `${dollars.format(c.spent)} spent after ${plural(c.elapsed, 'day')}` : 'not started'
  return `${dollars.format(c.budget)} over ${plural(c.days, 'day')} from ${dayOf(c.starts)}: ${state}`
}

/**
 * The Marketing screen. `form` is the campaign in the form (one being changed has its id), `problem` why
 * it was refused, and `removing` the id of a campaign whose removal is being confirmed.
 */
function marketingBody(data, { form, problem = '', removing = null }) {
  const { campaigns, sources, total, days, landings, optedIn, clicksSince } = data
  const tracked = sources.reduce((n, s) => n + s.signups, 0)
  const f = form ?? blankCampaign(landings[0])
  const campaignRows = campaigns.map((c) => `<tr class="camp" id="camp-${c.id}">
              <td colspan="${PARAMS.length + 6}"><div class="camp-head"><b>${esc(c.name)}</b>
                <span class="nw">${String(c.id) === removing
                  ? `${post(`${ADMIN_PATH}/campaigns/${c.id}/remove`, 'Yes, remove')} · <a class="link" href="${ADMIN_PATH}#camp-${c.id}">Keep</a>`
                  : `<span data-copy="${esc(c.link)}" hidden><button type="button" class="link">Copy link</button> · </span><a class="link" href="${ADMIN_PATH}?edit=${c.id}#camp-form">Edit</a> ·
                    <a class="link" href="${ADMIN_PATH}?remove=${c.id}#camp-${c.id}">Remove</a>`}</span></div>
                <a class="link-text" href="${esc(c.link)}" target="_blank" rel="noopener">${esc(c.link)}</a>
                ${c.budget != null || c.days ? `<br>${budgetLine(c)}` : ''}</td></tr>
              <tr>
              ${PARAMS.map(([key]) => `<td>${c[key] ? esc(c[key]) : '<span class="muted">any</span>'}</td>`).join('')}
              <td class="n">${c.clicks}</td><td class="n">${c.signups}</td><td class="n">${c.recent}</td><td class="n">${c.members}</td>
              <td class="n">${money(c.costPerClick)}</td><td class="n">${money(c.costPerAccount)}</td></tr>`).join('\n            ')
  return `
      <div class="rule">Campaigns</div>
      <p>A campaign is a landing page and the parameters its links carry. An account belongs to it when it signed up on that page from a link
        with every parameter the campaign gives; one left empty matches anything.</p>
      ${campaigns.length
        ? `<div class="tblwrap"><table class="figs">
            <tr>${PARAMS.map(([, label]) => `<th>${label}</th>`).join('')}<th class="n">Click-throughs</th><th class="n">Sign-ups</th><th class="n">Last ${days} days</th><th class="n">Members</th><th class="n">Cost per click</th><th class="n">Cost per account</th></tr>
            ${campaignRows}
          </table></div>
          <p class="fine" style="margin-top:10px">An account is counted under every campaign it matches, so a broad campaign and a narrow one can both count it.
            Removing a campaign changes nothing about the accounts it brought.</p>
          <p class="fine">A click-through is one opening of the landing page from a link with the campaign's parameters${clicksSince ? `, counted since ${dayOf(clicksSince)}` : ''}.
            Reloading the page is not counted again. The costs divide what the campaign has spent so far by its click-throughs and by its sign-ups:
            the budget spread evenly over its days, or the whole budget when it has no length.</p>`
        : '<p class="muted">No campaigns yet. Define one below to get its link.</p>'}

      <form class="form" id="camp-form" method="post" action="${ADMIN_PATH}/campaigns${f.id ? `/${esc(f.id)}` : ''}">
        <h3>${f.id ? 'Change a campaign' : 'Define a campaign'}</h3>
        <label>Name
          <input id="camp-name" name="name" type="text" maxlength="80" required value="${esc(f.name)}"${f.id ? ' autofocus' : ''}></label>
        <label>Landing page
          <select id="camp-landing" name="landing">
            ${landings.map((l) => `<option value="${esc(l)}"${f.landing === l ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <div class="pair">${PARAMS.map(([key, label, param]) => `<label>${label}
          <input id="camp-${key}" name="${key}" type="text" maxlength="100" autocapitalize="none" spellcheck="false" placeholder="any" value="${esc(f[key])}">
          <span class="muted hint">${param}</span></label>`).join('')}</div>
        <label>Budget, in dollars
          <input id="camp-budget" name="budget" type="number" min="0" step="0.01" placeholder="none" value="${esc(f.budget)}"></label>
        <div class="pair">
          <label>Starts
            <input id="camp-starts" name="starts" type="date" value="${esc(f.starts)}">
            <span class="muted hint">${f.id ? 'Unchanged, if left empty' : 'Today, if left empty'}</span></label>
          <label>Length, in days
            <input id="camp-days" name="days" type="number" min="1" max="3650" step="1" placeholder="open-ended" value="${esc(f.days)}">
            <span class="muted hint">The budget is spread over them</span></label>
        </div>
        ${problem ? `<p style="color:var(--bad);margin:0" role="alert">${esc(problem)}</p>` : ''}
        <div>${f.id
          ? `<button class="pri">Save campaign</button> <a class="link" style="margin-left:12px" href="${ADMIN_PATH}">Cancel</a>`
          : '<button class="pri">Add campaign</button>'}</div>
      </form>

      <div class="rule">Where sign-ups came from</div>
      <p>${tracked} of ${plural(total, 'account')} signed up on a landing page. Each row is one combination of page and parameters, as the link that led there gave them.</p>
      ${sources.length
        ? `<div class="tblwrap"><table class="figs">
            <tr><th>Landing page</th>${PARAMS.map(([, label]) => `<th>${label}</th>`).join('')}<th>Campaigns</th><th class="n">Sign-ups</th><th class="n">Last ${days} days</th><th class="n">Members</th><th>Latest</th></tr>
            ${sources.map((s) => `<tr>
              <td class="nw">${esc(s.landing)}</td>${PARAMS.map(([key]) => `<td>${cell(s[key])}</td>`).join('')}
              <td>${s.campaigns.length ? esc(s.campaigns.join(', ')) : '<span class="muted">none</span>'}</td>
              <td class="n">${s.signups}</td><td class="n">${s.recent}</td><td class="n">${s.members}</td><td class="nw">${day(s.latest)}</td></tr>`).join('\n            ')}
          </table></div>`
        : '<p class="muted">Nobody has signed up on a landing page yet.</p>'}
      <p class="fine" style="margin-top:10px">These are accounts, not visits: someone who opens a landing page and leaves is counted only in a campaign's click-throughs.
        An account counts once it has accepted the terms, under the link it first arrived by. Members are those paying now.</p>

      <div class="rule">Mailing list</div>
      <p>${optedIn === 1 ? '1 person has' : `${optedIn} people have`} asked for news and tips. The file has each address with its own unsubscribe link,
        which every marketing email must carry, along with your postal address.</p>
      <p><a class="btn" href="${ADMIN_PATH}/marketing-list.csv" download>Download the list</a></p>`
}

// ── users ────────────────────────────────────────────────────────────────────────────────────

const USER_FILTERS = [
  ['all', () => 'All', (u) => u.ready, 'accounts'],
  ['active', (days) => `Active in the last ${days} days`, (u) => u.ready && u.active, 'active'],
  ['members', () => 'Members', (u) => u.ready && u.plan === 'member', 'members'],
  ['gifted', () => 'Gifted', (u) => u.ready && u.plan === 'gift', 'gifted'],
  ['free', () => 'Free', (u) => u.ready && u.plan === 'free', 'free'],
  ['awaiting', () => 'Awaiting terms', (u) => !u.ready, 'awaitingTerms'],
]
const GIFT_STATUS = {
  waiting: () => 'Waiting to be used',
  active: (g) => `Active until ${day(g.until)}`,
  ended: (g) => `Ended ${day(g.until)}`,
  revoked: (g) => `Revoked ${day(g.revoked)}`,
}
const blankGift = () => ({ email: '', days: '365', note: '', notify: true })

function planCell(u) {
  if (!u.ready) return '<span class="muted">Has not accepted the terms</span>'
  if (u.plan === 'free') return 'Free'
  if (u.plan === 'gift') return `Gift until ${day(u.until)}`
  const paying = `Member, ${u.interval === 'year' ? 'yearly' : 'monthly'}${u.early ? ', early price' : ''}`
  const state = u.status === 'past_due' ? 'payment overdue' : u.cancels ? `ends ${day(u.until)}` : u.until ? `renews ${day(u.until)}` : ''
  return `${paying}${state ? `<br><span class="${u.status === 'past_due' || u.cancels ? 'warn' : 'muted'}">${state}</span>` : ''}`
}

/**
 * The Users screen. `show` is the filter on the list of accounts, `gift` what is in the gift form, `problem` why
 * it was refused, `notice` what the last change did, and `revoking` the id of a gift whose revoking is being confirmed.
 */
function usersBody(data, { show = 'all', gift = blankGift(), problem = '', notice = '', revoking = null }) {
  const { users, gifts, summary, days, listed, of } = data
  const active = USER_FILTERS.find(([id]) => id === show) ?? USER_FILTERS[0]
  const here = `${USERS_PATH}${active[0] === 'all' ? '' : `?show=${active[0]}`}`
  const rows = users.filter(active[2])
  const waiting = gifts.filter((g) => g.status === 'waiting')
  const attention = users.filter((u) => u.plan === 'member' && (u.status === 'past_due' || u.cancels))
  const from = (c) => (c ? [c.source, c.campaign, c.ad].filter(Boolean).join(' / ') || c.landing : null)
  // Revoking takes back every gift for the address, as `npm run gift -- --revoke` does, so it asks once first.
  const revokeButton = (g) => (g.status !== 'waiting' && g.status !== 'active' ? ''
    : String(g.id) === revoking
      ? `${post(`${ADMIN_PATH}/gifts/revoke`, 'Yes, revoke', { email: g.email, show: active[0] })} · <a class="link" href="${here}#gift-${g.id}">Keep</a>`
      : `<a class="link" href="${USERS_PATH}?${new URLSearchParams({ ...(active[0] === 'all' ? {} : { show: active[0] }), revoke: g.id })}#gift-${g.id}">Revoke</a>`)
  return `
      ${notice ? `<div class="notice" role="status" style="margin:18px 0 0"><span>${esc(notice)}</span></div>` : ''}
      ${problem ? `<div class="notice err" role="alert" style="margin:18px 0 0"><span>${esc(problem)}</span></div>` : ''}

      <div class="rule">Pending</div>
      ${waiting.length
        ? `<p>${plural(waiting.length, 'gift')} waiting to be used. Each starts the first time its address uses the app.</p>
            <div class="tblwrap"><table>
              <tr><th>Address</th><th>Length</th><th>Granted</th><th>Note</th><th></th></tr>
              ${waiting.map((w) => `<tr><td>${esc(w.email)}</td><td class="nw">${plural(w.days, 'day')}</td><td class="nw">${day(w.granted)}</td><td>${cell(w.note)}</td><td class="nw">${revokeButton(w)}</td></tr>`).join('\n              ')}
            </table></div>`
        : '<p class="muted">No gifts are waiting to be used.</p>'}
      ${attention.length
        ? `<p style="margin-top:18px">${plural(attention.length, 'membership')} overdue or set to end.</p>
            <div class="tblwrap"><table>
              <tr><th>Address</th><th>Membership</th></tr>
              ${attention.map((u) => `<tr><td>${esc(u.email)}</td><td>${planCell(u)}</td></tr>`).join('\n              ')}
            </table></div>`
        : '<p class="muted">No memberships are overdue or set to end.</p>'}

      <form class="form" id="gift-form" method="post" action="${ADMIN_PATH}/gifts">
        <h3>Gift a membership</h3>
        <input type="hidden" name="show" value="${active[0]}">
        <label>Email address
          <input id="gift-email" name="email" type="email" required value="${esc(gift.email)}"></label>
        <div class="pair">
          <label>Days
            <input id="gift-days" name="days" type="number" min="1" max="3650" step="1" required value="${esc(gift.days)}"></label>
          <label>Note, for you
            <input id="gift-note" name="note" type="text" maxlength="200" value="${esc(gift.note)}"></label>
        </div>
        <label class="check"><input id="gift-notify" name="notify" type="checkbox"${tick(gift.notify)}> Email them to say so</label>
        <p class="muted" style="margin:0">The gift waits for that address, whether or not it has an account yet, and the days count from its first use.
          A second gift to the same address starts when the first runs out.</p>
        <div><button class="pri">Gift membership</button></div>
      </form>

      <div class="rule">Gifts</div>
      ${gifts.length
        ? `<div class="tblwrap"><table>
            <tr><th>Address</th><th>Length</th><th>Granted</th><th>Status</th><th>Note</th><th></th></tr>
            ${gifts.map((x) => `<tr id="gift-${x.id}"><td>${esc(x.email)}</td><td class="nw">${plural(x.days, 'day')}</td><td class="nw">${day(x.granted)}</td>
              <td class="nw">${GIFT_STATUS[x.status](x)}</td><td>${cell(x.note)}</td><td class="nw">${revokeButton(x)}</td></tr>`).join('\n            ')}
          </table></div>
          <p class="fine" style="margin-top:10px">Revoking takes back every gift for that address, used or not.</p>`
        : '<p class="muted">No gifts yet.</p>'}

      <div class="rule" id="accounts">Accounts</div>
      <p>${plural(summary.accounts, 'account')}, ${summary.joined} of them from the last ${days} days. ${summary.early.taken} of ${summary.early.of} early-price places are taken.</p>
      <nav class="filters" aria-label="Accounts shown">${USER_FILTERS.map(([id, label, , key]) => `<a class="chip${active[0] === id ? ' on' : ''}" href="${USERS_PATH}${id === 'all' ? '' : `?show=${id}`}#accounts"${
        active[0] === id ? ' aria-current="true"' : ''}>${label(days)} ${summary[key]}</a>`).join('')}</nav>
      ${rows.length
        ? `<div class="tblwrap"><table>
            <tr><th>Address</th><th>Joined</th><th>Plays as</th><th>Plan</th><th>Last active</th><th>Came from</th></tr>
            ${rows.map((u) => `<tr>
              <td>${u.email ? esc(u.email) : '<span class="muted">none: imported, not yet claimed</span>'}${u.marketing ? ' <span class="muted" title="Asked for news and tips">✉</span>' : ''}</td>
              <td class="nw">${day(u.joined)}</td>
              <td>${SITE_IDS.filter((id) => u.usernames[id]).map((id) => `<a href="${esc(PROFILE[id] + encodeURIComponent(u.usernames[id]))}" target="_blank" rel="noopener">${esc(u.usernames[id])}</a> <span class="muted">${SITES[id].name}</span>`).join('<br>')}</td>
              <td>${planCell(u)}</td>
              <td class="nw">${u.lastActive ? ago(u.lastActive) : dash}</td>
              <td>${cell(from(u.cameFrom))}</td></tr>`).join('\n            ')}
          </table></div>`
        : '<p class="muted" style="margin-top:16px">No accounts match.</p>'}
      ${listed < of ? `<p class="fine" style="margin-top:10px">The newest ${listed} of ${of} accounts.</p>` : ''}
      <p class="fine" style="margin-top:10px">Last active is the last time the app checked that account's games, which it does whenever it is open.
        An account that never accepts the terms is deleted after a day.</p>`
}

export default async function adminRoutes(app) {
  const { accounts, config, mailer, pool } = app.ctx
  parseForms(app)

  app.addHook('preHandler', async (req, reply) => {
    const user = await app.visitor(req, reply)
    if (!user) return reply.redirect(LOGIN_PATH)
    if (!user.accepted_terms_at) return reply.redirect(WELCOME_PATH)
    if (!app.isAdmin(user)) {
      return sendPage(reply, gatePage({
        config, title: 'For admins',
        body: `<h2>That page is for admins</h2><p>You are signed in as ${esc(user.email)}.</p><div><a class="btn" href="${APP_PATH}">Back to Rank and File</a></div>`,
      }), 403)
    }
    req.user = user
  })

  const flashOptions = { path: ADMIN_PATH, httpOnly: true, sameSite: 'lax', secure: config.secureCookies }
  /** Go back to a screen after a change, with a line saying what happened. */
  const back = (reply, to, notice) => {
    if (notice) reply.setCookie(FLASH_COOKIE, notice, { ...flashOptions, signed: true, maxAge: 60 })
    return reply.redirect(to, 303)
  }
  /** The notice left by the form that led here. It is shown once. */
  const flash = (req, reply) => {
    if (!req.cookies[FLASH_COOKIE]) return ''
    const cookie = req.unsignCookie(req.cookies[FLASH_COOKIE])
    reply.clearCookie(FLASH_COOKIE, flashOptions)
    return cookie.valid ? cookie.value : ''
  }
  const page = (req, reply, { path, title, body }, status = 200) => sendPage(reply, adminPage({ title, path, sections: SECTIONS, email: req.user.email, body }), status)
  /** What the form refused, as a line for the person who sent it. Anything else is a bug and goes on up. */
  const refused = (err) => {
    if (!(err.statusCode < 500)) throw err
    return err.message
  }

  // Marketing: campaigns, the sign-ups each brought, and the mailing list.
  const marketing = async (req, reply, options = {}, status = 200) => page(req, reply, {
    path: ADMIN_PATH, title: 'Marketing', body: marketingBody(await marketingView(pool, config), options),
  }, status)

  // ?edit=<id> puts that campaign in the form; ?remove=<id> asks before removing it.
  app.get(ADMIN_PATH, async (req, reply) => {
    const data = await marketingView(pool, config)
    const editing = data.campaigns.find((c) => String(c.id) === req.query.edit)
    return page(req, reply, {
      path: ADMIN_PATH, title: 'Marketing',
      body: marketingBody(data, { form: editing && campaignForm(editing, String(editing.id)), removing: req.query.remove ?? null }),
    })
  })

  // Fields: name, landing, source, medium, campaign, ad, budget, starts, days. Only the name and the page are required.
  app.post(`${ADMIN_PATH}/campaigns`, async (req, reply) => {
    try {
      await addCampaign(pool, req.body)
    } catch (err) {
      return marketing(req, reply, { form: campaignForm(req.body ?? {}), problem: refused(err) }, 400)
    }
    return back(reply, ADMIN_PATH)
  })

  // The same fields, for a campaign that exists.
  app.post(`${ADMIN_PATH}/campaigns/:id`, async (req, reply) => {
    try {
      await changeCampaign(pool, req.params.id, req.body)
    } catch (err) {
      return marketing(req, reply, { form: campaignForm(req.body ?? {}, req.params.id), problem: refused(err) }, 400)
    }
    return back(reply, `${ADMIN_PATH}#camp-${encodeURIComponent(req.params.id)}`)
  })

  app.post(`${ADMIN_PATH}/campaigns/:id/remove`, async (req, reply) => {
    await removeCampaign(pool, req.params.id)
    return back(reply, ADMIN_PATH)
  })

  // What `npm run marketing-list` prints, as a file.
  app.get(`${ADMIN_PATH}/marketing-list.csv`, async (req, reply) => {
    reply.header('Content-Disposition', 'attachment; filename="rank-and-file-marketing-list.csv"').header('Cache-Control', 'no-store').type('text/csv; charset=utf-8')
    return marketingCsv(await marketingList(pool, accounts, config))
  })

  // Users: accounts, members and gifts. ?show=<filter> narrows the accounts; ?revoke=<id> asks before revoking a gift.
  const usersUrl = (show) => `${USERS_PATH}${USER_FILTERS.some(([id]) => id === show) && show !== 'all' ? `?show=${show}` : ''}`

  app.get(USERS_PATH, async (req, reply) => page(req, reply, {
    path: USERS_PATH, title: 'Users',
    body: usersBody(await usersView(pool), { show: req.query.show, revoking: req.query.revoke ?? null, notice: flash(req, reply) }),
  }))

  // Fields: email, days, note, and notify when they are to be emailed. What `npm run gift` does.
  app.post(`${ADMIN_PATH}/gifts`, async (req, reply) => {
    const { email = '', days = '', note = '', notify, show } = req.body ?? {}
    let gift
    try {
      gift = await giveGift({ pool, mailer, config }, { email, days, note, notify: notify === 'on' })
    } catch (err) {
      return page(req, reply, {
        path: USERS_PATH, title: 'Users',
        body: usersBody(await usersView(pool), { show, gift: { email, days, note, notify: notify === 'on' }, problem: refused(err) }),
      }, 400)
    }
    if (gift.problem) req.log.error(`Could not send a gift email: ${gift.problem}`)
    return back(reply, usersUrl(show), `Gifted ${plural(gift.days, 'day')} to ${gift.email}. It starts ${gift.queued ? 'when the gift they already have runs out' : 'when they next use Rank and File signed in with that address'}. ${
      gift.emailed ? 'They have been emailed.' : gift.problem ? 'The email to tell them could not be sent.' : 'No email was sent.'}`)
  })

  // Fields: email. Revokes every gift for that address, used or not.
  app.post(`${ADMIN_PATH}/gifts/revoke`, async (req, reply) => {
    const { email, show } = req.body ?? {}
    let revoked
    try {
      revoked = await revokeGift(pool, email)
    } catch (err) {
      return page(req, reply, { path: USERS_PATH, title: 'Users', body: usersBody(await usersView(pool), { show, problem: refused(err) }) }, 400)
    }
    return back(reply, usersUrl(show), revoked ? `Revoked ${plural(revoked, 'gift')} for ${normalizeEmail(email)}.` : `No gifts were in force for ${normalizeEmail(email)}.`)
  })
}
