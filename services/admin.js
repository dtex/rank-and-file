// What the admin screens show and change (routes/admin.js). Unlike everything else in the app,
// this reads across accounts.
import { AD_PARAMS, cameFrom, cleanParam, isEmail, normalizeEmail } from './accounts.js'
import { MEMBER_STATUSES } from './billing.js'
import { grantGift, hasGift, listGifts, revokeGifts } from './entitlement.js'
import { giftEmail } from './mailer.js'
import { EARLY_PLACES, earlyPlaces } from './pricing.js'
import { LANDING_PAGES } from './site.js'
import { usernamesOf } from './sites.js'

/** "Recent" and "active" on the admin screens mean within this many days. */
export const RECENT_DAYS = 7
/** The most accounts the Users screen lists, newest first. */
const USERS_LISTED = 1000

const refuse = (message) => Object.assign(new Error(message), { statusCode: 400 })
/** What a sign-up's came_from holds besides the page, in the order the screens show them. */
const PARAMS = Object.values(AD_PARAMS)

// ── marketing ────────────────────────────────────────────────────────────────────────────────

/** A sign-up belongs to a campaign with its page and every parameter the campaign gives. */
const matches = (campaign, from) => campaign.landing === from.landing && PARAMS.every((k) => !campaign[k] || campaign[k] === from[k])

/** The link to put behind a campaign's ads: its page, with its parameters on the address. */
function campaignLink(baseUrl, campaign) {
  const query = new URLSearchParams(Object.entries(AD_PARAMS).filter(([, key]) => campaign[key]).map(([param, key]) => [param, campaign[key]]))
  return `${baseUrl}${campaign.landing}${query.size ? `?${query}` : ''}`
}

/**
 * How many accounts each combination of landing page and parameters brought, most first. An account
 * counts once it has accepted the terms; one that never does is deleted within a day (accounts.cleanup).
 */
async function signupSources(pool) {
  const { rows } = await pool.query(
    `select came_from->>'landing' as landing, came_from->>'source' as source, came_from->>'medium' as medium,
            came_from->>'campaign' as campaign, came_from->>'ad' as ad,
            count(*)::int as signups,
            (count(*) filter (where created_at > now() - $2 * interval '1 day'))::int as recent,
            (count(*) filter (where subscription_status = any($1)))::int as members,
            extract(epoch from max(created_at))::int as latest
     from users where accepted_terms_at is not null and came_from is not null
     group by 1, 2, 3, 4, 5 order by signups desc, latest desc`,
    [MEMBER_STATUSES, RECENT_DAYS],
  )
  return rows
}

/**
 * Count one opening of a landing page, under the parameters its address carried (public/lp.js).
 * Only the day's total is kept. The address comes from the browser, so anything that is not one of
 * our landing pages is ignored.
 */
export async function recordVisit(pool, page) {
  const from = cameFrom(page)
  if (!from || !LANDING_PAGES.includes(from.landing)) return
  await pool.query(
    `insert into landing_visits (landing, source, medium, campaign, ad, visits) values ($1, $2, $3, $4, $5, 1)
     on conflict (day, landing, source, medium, campaign, ad) do update set visits = landing_visits.visits + 1`,
    [from.landing, ...PARAMS.map((k) => from[k] ?? '')],
  )
}

/** How many times each combination of landing page and parameters was opened. */
async function visitSources(pool) {
  const { rows } = await pool.query(
    `select landing, source, medium, campaign, ad, sum(visits)::int as clicks from landing_visits group by 1, 2, 3, 4, 5`)
  return rows
}

const cents = (n) => Math.round(n * 100) / 100

/**
 * What a campaign has cost so far and what each click-through and account cost. With a length, the
 * budget is taken as spent evenly over the run; without one, as spent in full. A campaign with no
 * budget, or nothing yet to divide by, has no cost to show.
 */
function costs(c, clicks, signups) {
  const spent = c.budget == null ? null : c.days ? cents(c.budget * c.elapsed / c.days) : c.budget
  const per = (n) => (spent == null || !n ? null : cents(spent / n))
  return { spent, costPerClick: per(clicks), costPerAccount: per(signups) }
}

/** The Marketing screen: the campaigns with what each brought and cost, every combination seen, and the size of the mailing list. */
export async function marketingView(pool, config) {
  const sources = await signupSources(pool)
  const visits = await visitSources(pool)
  // `elapsed` is how many days of its run a campaign has had, counting today.
  const campaigns = (await pool.query(
    `select id, name, landing, source, medium, campaign, ad, budget::float8 as budget, duration_days as days,
            to_char(starts_on, 'YYYY-MM-DD') as starts,
            greatest(0, least(duration_days, current_date - starts_on + 1)) as elapsed
     from campaigns order by created_at, id`)).rows
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0)
  const since = (await pool.query(`select to_char(min(day), 'YYYY-MM-DD') as day from landing_visits`)).rows[0].day
  const counts = (await pool.query(
    `select (count(*) filter (where accepted_terms_at is not null))::int as total,
            (count(*) filter (where accepted_terms_at is not null and marketing_opt_in and email is not null))::int as opted_in from users`)).rows[0]
  return {
    days: RECENT_DAYS,
    landings: LANDING_PAGES,
    total: counts.total,
    optedIn: counts.opted_in,
    campaigns: campaigns.map((c) => {
      const mine = sources.filter((s) => matches(c, s))
      const clicks = sum(visits.filter((v) => matches(c, v)), 'clicks')
      const signups = sum(mine, 'signups')
      return { ...c, link: campaignLink(config.baseUrl, c), clicks, signups, recent: sum(mine, 'recent'), members: sum(mine, 'members'), ...costs(c, clicks, signups) }
    }),
    clicksSince: since,
    sources: sources.map((s) => ({ ...s, campaigns: campaigns.filter((c) => matches(c, s)).map((c) => c.name) })),
  }
}

const given = (value) => value != null && String(value).trim() !== ''

/** A campaign's settings as they are kept, in the order of the columns. Refuses what cannot be kept. */
function campaignFields(input = {}) {
  const name = String(input.name ?? '').trim().slice(0, 80)
  if (!name) throw refuse('Give the campaign a name.')
  if (!LANDING_PAGES.includes(input.landing)) throw refuse('Choose the landing page the campaign leads to.')
  const params = PARAMS.map((k) => cleanParam(input[k]) || null)
  const budget = given(input.budget) ? Number(input.budget) : null
  if (budget != null && !(budget >= 0 && budget <= 10_000_000)) throw refuse('Give the budget in dollars, or leave it empty.')
  const days = given(input.days) ? Number(input.days) : null
  if (days != null && !(Number.isInteger(days) && days >= 1 && days <= 3650)) throw refuse('Give the length in whole days, from 1 to 3650, or leave it empty.')
  const starts = given(input.starts) ? String(input.starts).trim() : null
  if (starts != null && !(/^\d{4}-\d{2}-\d{2}$/.test(starts) && new Date(`${starts}T00:00:00Z`).toISOString().startsWith(starts))) throw refuse('Give the day the campaign starts.')
  return [name, input.landing, ...params, budget == null ? null : cents(budget), days, starts]
}

/**
 * Define a campaign: a name, a landing page, the parameters its links carry, and what it costs:
 * { name, landing, source, medium, campaign, ad, budget, starts, days }. Any parameter may be left
 * out, and so may the budget and the length. A campaign with no start day starts today.
 */
export async function addCampaign(pool, input) {
  await pool.query(
    `insert into campaigns (name, landing, source, medium, campaign, ad, budget, duration_days, starts_on)
     values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce($9::date, current_date))`,
    campaignFields(input))
}

/** Change a campaign's settings. Its counts follow, because they are worked out from the settings each time. */
export async function changeCampaign(pool, id, input) {
  const fields = campaignFields(input)
  if (!/^\d{1,15}$/.test(String(id))) return
  await pool.query(
    `update campaigns set name = $1, landing = $2, source = $3, medium = $4, campaign = $5, ad = $6, budget = $7, duration_days = $8,
            starts_on = coalesce($9::date, starts_on)
     where id = $10`,
    [...fields, id])
}

/** Forget a campaign. The accounts it brought keep what they arrived with. */
export async function removeCampaign(pool, id) {
  if (!/^\d{1,15}$/.test(String(id))) return
  await pool.query('delete from campaigns where id = $1', [id])
}

/** The people who asked for news and tips, each with their own unsubscribe link (npm run marketing-list). */
export async function marketingList(pool, accounts, config) {
  const { rows } = await pool.query('select id, email from users where marketing_opt_in and accepted_terms_at is not null and email is not null order by email')
  return rows.map((u) => ({ email: u.email, unsubscribeUrl: `${config.baseUrl}/unsubscribe?t=${accounts.unsubscribeToken(u.id)}` }))
}

export const marketingCsv = (list) => ['email,unsubscribe_url', ...list.map((u) => `${u.email},${u.unsubscribeUrl}`)].join('\n') + '\n'

// ── users ────────────────────────────────────────────────────────────────────────────────────

/** The Users screen: every account with its plan and when it was last used, every gift, and the totals. */
export async function usersView(pool) {
  const { rows } = await pool.query(
    `select u.email, extract(epoch from u.created_at)::int as joined, u.accepted_terms_at is not null as ready, u.marketing_opt_in as marketing,
            u.came_from, u.subscription_status as status, u.subscription_interval as interval,
            extract(epoch from u.subscription_period_end)::int as period_end, u.subscription_cancel_at_period_end as cancels,
            p.data->'settings' as settings, (p.data->>'lastSync')::numeric as last_sync,
            (select extract(epoch from max(s.last_seen_at))::int from sessions s where s.user_id = u.id) as last_seen,
            (select extract(epoch from max(g.expires_at))::int from gifts g where g.redeemed_by = u.id and g.revoked_at is null and g.expires_at > now()) as gift_until,
            exists (select 1 from early_adopters e where e.user_id = u.id) as early
     from users u left join progress p on p.user_id = u.id
     order by u.created_at desc limit $1`,
    [USERS_LISTED],
  )
  const since = Date.now() / 1000 - RECENT_DAYS * 86400
  const users = rows.map((u) => {
    const member = MEMBER_STATUSES.includes(u.status)
    // The app syncs whenever it is open, so the last sync is the best sign of use; a session is the fallback.
    const lastActive = Math.max(Number(u.last_sync) || 0, u.last_seen || 0) || null
    return {
      email: u.email, joined: u.joined, ready: u.ready, marketing: u.marketing, cameFrom: u.came_from,
      usernames: usernamesOf(u.settings ?? {}),
      plan: member ? 'member' : u.gift_until ? 'gift' : 'free',
      // For a member: Stripe's state, how they pay, and when the period they paid for ends.
      status: member ? u.status : null, interval: member ? u.interval : null, early: u.early,
      until: member ? u.period_end : u.gift_until, cancels: member && u.cancels,
      lastActive, active: !!lastActive && lastActive > since,
    }
  })
  const ready = users.filter((u) => u.ready)
  const count = (test) => ready.filter(test).length
  const early = await earlyPlaces(pool)
  const all = (await pool.query('select count(*)::int as n from users')).rows[0].n
  return {
    days: RECENT_DAYS,
    listed: users.length,
    of: all,
    summary: {
      accounts: ready.length, active: count((u) => u.active), joined: count((u) => u.joined > since),
      members: count((u) => u.plan === 'member'), gifted: count((u) => u.plan === 'gift'), free: count((u) => u.plan === 'free'),
      awaitingTerms: users.length - ready.length, early: { taken: early.taken, of: EARLY_PLACES },
    },
    users,
    gifts: (await listGifts(pool)).reverse(),
  }
}

/**
 * Gift a membership to an address, as `npm run gift` does, and tell them unless `notify` is false.
 * The gift stands whether or not the email goes out. Returns { queued, emailed, problem }.
 */
export async function giveGift({ pool, mailer, config }, input = {}) {
  const email = normalizeEmail(input.email)
  const days = Number(input.days ?? 365)
  if (!isEmail(email)) throw refuse('Enter a valid email address.')
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw refuse('Give the length in whole days, from 1 to 3650.')
  const note = String(input.note ?? '').trim().slice(0, 200) || null
  // A gift already waiting or running means this one starts after it, and the email says so.
  const queued = await hasGift(pool, email)
  await grantGift(pool, { email, days, note })
  if (input.notify === false) return { email, days, queued, emailed: false, problem: null }
  try {
    await mailer.send({ to: email, ...giftEmail({ baseUrl: config.baseUrl, days, queued }) })
    return { email, days, queued, emailed: true, problem: null }
  } catch (err) {
    return { email, days, queued, emailed: false, problem: err.message }
  }
}

/** Cancel every gift for an address, used or not. Returns how many were revoked. */
export async function revokeGift(pool, email) {
  email = normalizeEmail(email)
  if (!isEmail(email)) throw refuse('Enter a valid email address.')
  return revokeGifts(pool, email)
}
