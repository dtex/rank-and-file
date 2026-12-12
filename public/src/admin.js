// The admin screens, Marketing and Users, reached from Settings by the addresses in ADMIN_ACCOUNTS.
// The server refuses anyone else (routes/admin.js), so nothing here needs hiding.
import { html, nothing } from 'lit'
import { SITES, View, ago, api, day, footer, profileUrl } from './lib.js'

const SECTIONS = [['marketing', 'Marketing'], ['users', 'Users']]
/** What a link to a landing page can carry: the key it is kept under, its label, and its name on the address. */
const PARAMS = [['source', 'Source', 'utm_source'], ['medium', 'Medium', 'utm_medium'], ['campaign', 'Campaign tag', 'utm_campaign'], ['ad', 'Ad', 'utm_content']]
const dash = html`<span class="muted">–</span>`
const cell = (v) => v || dash
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

class CbAdmin extends View {
  static properties = { section: {} }

  render() {
    return html`<div class="page"><div class="admin">
      <p><a class="caps" href="#settings">← Settings</a></p>
      <h2>Admin</h2>
      <nav class="seg" aria-label="Admin screens">${SECTIONS.map(([id, label]) => html`<a class="btn" href="#admin-${id}"
        aria-current=${this.section === id ? 'page' : 'false'}>${label}</a>`)}</nav>
      ${this.section === 'users' ? html`<cb-admin-users></cb-admin-users>` : html`<cb-admin-marketing></cb-admin-marketing>`}
    </div>${footer()}</div>`
  }
}
customElements.define('cb-admin', CbAdmin)

const blankCampaign = (landing = '') => ({ id: null, name: '', landing, source: '', medium: '', campaign: '', ad: '', budget: '', starts: '', days: '' })
const dollars = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' })
const money = (n) => (n == null ? dash : dollars.format(n))
/** A campaign's start, kept as 2026-12-01, as the screens write a day. */
const dayOf = (date) => day(new Date(`${date}T00:00`).getTime() / 1000)

/** A campaign's budget and run in a line, with what has been spent so far. */
function budgetLine(c) {
  if (c.budget == null) return c.days ? `${plural(c.days, 'day')} from ${dayOf(c.starts)}, no budget` : nothing
  if (!c.days) return `${dollars.format(c.budget)} budget`
  const state = c.elapsed >= c.days ? 'finished' : c.elapsed ? `${dollars.format(c.spent)} spent after ${plural(c.elapsed, 'day')}` : 'not started'
  return `${dollars.format(c.budget)} over ${plural(c.days, 'day')} from ${dayOf(c.starts)}: ${state}`
}

class CbAdminMarketing extends View {
  static properties = { data: { state: true }, error: { state: true }, problem: { state: true }, form: { state: true }, copied: { state: true }, removing: { state: true } }

  async connectedCallback() {
    super.connectedCallback()
    try {
      this.data = await api('/api/admin/marketing')
      this.form = blankCampaign(this.data.landings[0])
    } catch (err) {
      this.error = err.message
    }
  }

  /** Add the campaign in the form, or save it over the one being edited. */
  async save() {
    this.problem = ''
    const { id, ...body } = this.form
    try {
      this.data = id ? await api(`/api/admin/campaigns/${id}`, { method: 'PUT', body }) : await api('/api/admin/campaigns', { method: 'POST', body })
      this.form = blankCampaign(this.data.landings[0])
    } catch (err) {
      this.problem = err.message
    }
  }

  /** Put a campaign's settings in the form to change them. */
  async edit(c) {
    this.problem = ''
    this.form = Object.fromEntries(Object.keys(blankCampaign()).map((key) => [key, c[key] ?? '']))
    await this.updateComplete
    this.querySelector('#camp-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    this.querySelector('#camp-name')?.focus({ preventScroll: true })
  }

  async remove(id) {
    this.problem = ''
    try {
      this.data = await api(`/api/admin/campaigns/${id}`, { method: 'DELETE' })
      this.removing = null
      if (this.form.id === id) this.form = blankCampaign(this.data.landings[0])
    } catch (err) {
      this.problem = err.message
    }
  }

  async copy(c) {
    try {
      await navigator.clipboard.writeText(c.link)
      this.copied = c.id
    } catch {
      // The link is on the page to copy by hand.
    }
  }

  set(key, value) {
    this.form = { ...this.form, [key]: value }
  }

  render() {
    if (this.error) return html`<p style="color:var(--bad)">${this.error}</p>`
    if (!this.data) return html`<p class="muted">Loading…</p>`
    const { campaigns, sources, total, days, landings, optedIn, clicksSince } = this.data
    const tracked = sources.reduce((n, s) => n + s.signups, 0)
    const f = this.form
    return html`
      <div class="rule">Campaigns</div>
      <p>A campaign is a landing page and the parameters its links carry. An account belongs to it when it signed up on that page from a link
        with every parameter the campaign gives; one left empty matches anything.</p>
      ${campaigns.length
        ? html`<div class="tblwrap"><table class="figs">
            <tr><th>Campaign</th>${PARAMS.map(([, label]) => html`<th>${label}</th>`)}<th class="n">Click-throughs</th><th class="n">Sign-ups</th><th class="n">Last ${days} days</th><th class="n">Members</th><th class="n">Cost per click</th><th class="n">Cost per account</th><th></th></tr>
            ${campaigns.map((c) => html`<tr>
              <td><b>${c.name}</b><br><a class="link-text" href=${c.link} target="_blank" rel="noopener">${c.link}</a>
                ${c.budget != null || c.days ? html`<br><span class="nw">${budgetLine(c)}</span>` : nothing}</td>
              ${PARAMS.map(([key]) => html`<td>${c[key] || html`<span class="muted">any</span>`}</td>`)}
              <td class="n">${c.clicks}</td><td class="n">${c.signups}</td><td class="n">${c.recent}</td><td class="n">${c.members}</td>
              <td class="n">${money(c.costPerClick)}</td><td class="n">${money(c.costPerAccount)}</td>
              <td class="nw">${this.removing === c.id
                ? html`<button class="link" @click=${() => this.remove(c.id)}>Yes, remove</button> · <button class="link" @click=${() => (this.removing = null)}>Keep</button>`
                : html`<button class="link" @click=${() => this.copy(c)}>${this.copied === c.id ? 'Copied' : 'Copy link'}</button> ·
                    <button class="link" @click=${() => this.edit(c)}>Edit</button> ·
                    <button class="link" @click=${() => (this.removing = c.id)}>Remove</button>`}</td></tr>`)}
          </table></div>
          <p class="fine" style="margin-top:10px">An account is counted under every campaign it matches, so a broad campaign and a narrow one can both count it.
            Removing a campaign changes nothing about the accounts it brought.</p>
          <p class="fine">A click-through is one opening of the landing page from a link with the campaign's parameters${clicksSince ? html`, counted since ${dayOf(clicksSince)}` : nothing}.
            Reloading the page is not counted again. The costs divide what the campaign has spent so far by its click-throughs and by its sign-ups:
            the budget spread evenly over its days, or the whole budget when it has no length.</p>`
        : html`<p class="muted">No campaigns yet. Define one below to get its link.</p>`}

      <form class="form" id="camp-form" @submit=${(e) => { e.preventDefault(); this.save() }}>
        <h3>${f.id ? 'Change a campaign' : 'Define a campaign'}</h3>
        <label>Name
          <input id="camp-name" type="text" maxlength="80" required .value=${f.name} @input=${(e) => this.set('name', e.target.value)}></label>
        <label>Landing page
          <select id="camp-landing" @change=${(e) => this.set('landing', e.target.value)}>
            ${landings.map((l) => html`<option value=${l} ?selected=${f.landing === l}>${l}</option>`)}</select></label>
        <div class="pair">${PARAMS.map(([key, label, param]) => html`<label>${label}
          <input id="camp-${key}" type="text" maxlength="100" autocapitalize="none" spellcheck="false" placeholder="any" .value=${f[key]} @input=${(e) => this.set(key, e.target.value)}>
          <span class="muted hint">${param}</span></label>`)}</div>
        <label>Budget, in dollars
          <input id="camp-budget" type="number" min="0" step="0.01" placeholder="none" .value=${String(f.budget)} @input=${(e) => this.set('budget', e.target.value)}></label>
        <div class="pair">
          <label>Starts
            <input id="camp-starts" type="date" .value=${f.starts} @input=${(e) => this.set('starts', e.target.value)}>
            <span class="muted hint">Today, if left empty</span></label>
          <label>Length, in days
            <input id="camp-days" type="number" min="1" max="3650" step="1" placeholder="open-ended" .value=${String(f.days)} @input=${(e) => this.set('days', e.target.value)}>
            <span class="muted hint">The budget is spread over them</span></label>
        </div>
        ${this.problem ? html`<p style="color:var(--bad);margin:0">${this.problem}</p>` : nothing}
        <div>${f.id
          ? html`<button class="pri">Save campaign</button> <button type="button" class="link" style="margin-left:12px" @click=${() => (this.form = blankCampaign(landings[0]))}>Cancel</button>`
          : html`<button class="pri">Add campaign</button>`}</div>
      </form>

      <div class="rule">Where sign-ups came from</div>
      <p>${tracked} of ${plural(total, 'account')} signed up on a landing page. Each row is one combination of page and parameters, as the link that led there gave them.</p>
      ${sources.length
        ? html`<div class="tblwrap"><table class="figs">
            <tr><th>Landing page</th>${PARAMS.map(([, label]) => html`<th>${label}</th>`)}<th>Campaigns</th><th class="n">Sign-ups</th><th class="n">Last ${days} days</th><th class="n">Members</th><th>Latest</th></tr>
            ${sources.map((s) => html`<tr>
              <td class="nw">${s.landing}</td>${PARAMS.map(([key]) => html`<td>${cell(s[key])}</td>`)}
              <td>${s.campaigns.length ? s.campaigns.join(', ') : html`<span class="muted">none</span>`}</td>
              <td class="n">${s.signups}</td><td class="n">${s.recent}</td><td class="n">${s.members}</td><td class="nw">${day(s.latest)}</td></tr>`)}
          </table></div>`
        : html`<p class="muted">Nobody has signed up on a landing page yet.</p>`}
      <p class="fine" style="margin-top:10px">These are accounts, not visits: someone who opens a landing page and leaves is counted only in a campaign's click-throughs.
        An account counts once it has accepted the terms, under the link it first arrived by. Members are those paying now.</p>

      <div class="rule">Mailing list</div>
      <p>${optedIn === 1 ? '1 person has' : `${optedIn} people have`} asked for news and tips. The file has each address with its own unsubscribe link,
        which every marketing email must carry, along with your postal address.</p>
      <p><a class="btn" href="/api/admin/marketing-list.csv" download>Download the list</a></p>`
  }
}
customElements.define('cb-admin-marketing', CbAdminMarketing)

const USER_FILTERS = [
  ['all', 'All', (u) => u.ready, 'accounts'],
  ['active', (days) => `Active in the last ${days} days`, (u) => u.ready && u.active, 'active'],
  ['members', 'Members', (u) => u.ready && u.plan === 'member', 'members'],
  ['gifted', 'Gifted', (u) => u.ready && u.plan === 'gift', 'gifted'],
  ['free', 'Free', (u) => u.ready && u.plan === 'free', 'free'],
  ['awaiting', 'Awaiting terms', (u) => !u.ready, 'awaitingTerms'],
]
const GIFT_STATUS = {
  waiting: () => 'Waiting to be used',
  active: (g) => `Active until ${day(g.until)}`,
  ended: (g) => `Ended ${day(g.until)}`,
  revoked: (g) => `Revoked ${day(g.revoked)}`,
}
const blankGift = () => ({ email: '', days: 365, note: '', notify: true })

class CbAdminUsers extends View {
  static properties = { data: { state: true }, error: { state: true }, problem: { state: true }, msg: { state: true }, filter: { state: true }, gift: { state: true }, revoking: { state: true }, busy: { state: true } }

  constructor() {
    super()
    this.filter = 'all'
    this.gift = blankGift()
  }

  async connectedCallback() {
    super.connectedCallback()
    try {
      this.data = await api('/api/admin/users')
    } catch (err) {
      this.error = err.message
    }
  }

  async give() {
    this.problem = this.msg = ''
    this.busy = true
    try {
      const { gift, ...data } = await api('/api/admin/gifts', { method: 'POST', body: this.gift })
      this.data = data
      this.msg = `Gifted ${plural(gift.days, 'day')} to ${gift.email}. It starts ${gift.queued ? 'when the gift they already have runs out' : 'when they next use Rank and File signed in with that address'}.
        ${gift.emailed ? 'They have been emailed.' : gift.problem ? 'The email to tell them could not be sent.' : 'No email was sent.'}`
      this.gift = blankGift()
    } catch (err) {
      this.problem = err.message
    }
    this.busy = false
  }

  async revoke(email) {
    this.problem = this.msg = ''
    try {
      const { revoked, ...data } = await api('/api/admin/gifts/revoke', { method: 'POST', body: { email } })
      this.data = data
      this.msg = revoked ? `Revoked ${plural(revoked, 'gift')} for ${email}.` : `No gifts were in force for ${email}.`
    } catch (err) {
      this.problem = err.message
    }
    this.revoking = null
  }

  setGift(key, value) {
    this.gift = { ...this.gift, [key]: value }
  }

  /** The button that revokes a gift, asking once first. It revokes every gift for the address, as `npm run gift -- --revoke` does. */
  revokeButton(g) {
    if (g.status !== 'waiting' && g.status !== 'active') return nothing
    return this.revoking === g.id
      ? html`<button class="link" @click=${() => this.revoke(g.email)}>Yes, revoke</button> · <button class="link" @click=${() => (this.revoking = null)}>Keep</button>`
      : html`<button class="link" @click=${() => (this.revoking = g.id)}>Revoke</button>`
  }

  plan(u) {
    if (!u.ready) return html`<span class="muted">Has not accepted the terms</span>`
    if (u.plan === 'free') return 'Free'
    if (u.plan === 'gift') return `Gift until ${day(u.until)}`
    const paying = `Member, ${u.interval === 'year' ? 'yearly' : 'monthly'}${u.early ? ', early price' : ''}`
    const state = u.status === 'past_due' ? 'payment overdue' : u.cancels ? `ends ${day(u.until)}` : u.until ? `renews ${day(u.until)}` : ''
    return html`${paying}${state ? html`<br><span class=${u.status === 'past_due' || u.cancels ? 'warn' : 'muted'}>${state}</span>` : nothing}`
  }

  render() {
    if (this.error) return html`<p style="color:var(--bad)">${this.error}</p>`
    if (!this.data) return html`<p class="muted">Loading…</p>`
    const { users, gifts, summary, days, listed, of } = this.data
    const active = USER_FILTERS.find(([id]) => id === this.filter) ?? USER_FILTERS[0]
    const rows = users.filter(active[2])
    const waiting = gifts.filter((g) => g.status === 'waiting')
    const attention = users.filter((u) => u.plan === 'member' && (u.status === 'past_due' || u.cancels))
    const g = this.gift
    const from = (c) => (c ? [c.source, c.campaign, c.ad].filter(Boolean).join(' / ') || c.landing : null)
    return html`
      ${this.msg ? html`<div class="notice" role="status" style="margin:18px 0 0"><span>${this.msg}</span></div>` : nothing}
      ${this.problem ? html`<div class="notice err" role="alert" style="margin:18px 0 0"><span>${this.problem}</span></div>` : nothing}

      <div class="rule">Pending</div>
      ${waiting.length
        ? html`<p>${plural(waiting.length, 'gift')} waiting to be used. Each starts the first time its address uses the app.</p>
            <div class="tblwrap"><table>
              <tr><th>Address</th><th>Length</th><th>Granted</th><th>Note</th><th></th></tr>
              ${waiting.map((w) => html`<tr><td>${w.email}</td><td class="nw">${plural(w.days, 'day')}</td><td class="nw">${day(w.granted)}</td><td>${cell(w.note)}</td><td class="nw">${this.revokeButton(w)}</td></tr>`)}
            </table></div>`
        : html`<p class="muted">No gifts are waiting to be used.</p>`}
      ${attention.length
        ? html`<p style="margin-top:18px">${plural(attention.length, 'membership')} overdue or set to end.</p>
            <div class="tblwrap"><table>
              <tr><th>Address</th><th>Membership</th></tr>
              ${attention.map((u) => html`<tr><td>${u.email}</td><td>${this.plan(u)}</td></tr>`)}
            </table></div>`
        : html`<p class="muted">No memberships are overdue or set to end.</p>`}

      <form class="form" @submit=${(e) => { e.preventDefault(); this.give() }}>
        <h3>Gift a membership</h3>
        <label>Email address
          <input id="gift-email" type="email" required .value=${g.email} @input=${(e) => this.setGift('email', e.target.value)}></label>
        <div class="pair">
          <label>Days
            <input id="gift-days" type="number" min="1" max="3650" step="1" required .value=${String(g.days)} @input=${(e) => this.setGift('days', Number(e.target.value))}></label>
          <label>Note, for you
            <input id="gift-note" type="text" maxlength="200" .value=${g.note} @input=${(e) => this.setGift('note', e.target.value)}></label>
        </div>
        <label class="check"><input id="gift-notify" type="checkbox" .checked=${g.notify} @change=${(e) => this.setGift('notify', e.target.checked)}> Email them to say so</label>
        <p class="muted" style="margin:0">The gift waits for that address, whether or not it has an account yet, and the days count from its first use.
          A second gift to the same address starts when the first runs out.</p>
        <div><button class="pri" ?disabled=${this.busy}>Gift membership</button></div>
      </form>

      <div class="rule">Gifts</div>
      ${gifts.length
        ? html`<div class="tblwrap"><table>
            <tr><th>Address</th><th>Length</th><th>Granted</th><th>Status</th><th>Note</th><th></th></tr>
            ${gifts.map((x) => html`<tr><td>${x.email}</td><td class="nw">${plural(x.days, 'day')}</td><td class="nw">${day(x.granted)}</td>
              <td class="nw">${GIFT_STATUS[x.status](x)}</td><td>${cell(x.note)}</td><td class="nw">${this.revokeButton(x)}</td></tr>`)}
          </table></div>
          <p class="fine" style="margin-top:10px">Revoking takes back every gift for that address, used or not.</p>`
        : html`<p class="muted">No gifts yet.</p>`}

      <div class="rule">Accounts</div>
      <p>${plural(summary.accounts, 'account')}, ${summary.joined} of them from the last ${days} days. ${summary.early.taken} of ${summary.early.of} early-price places are taken.</p>
      <div class="filters">${USER_FILTERS.map(([id, label, , key]) => html`<button class="chip ${this.filter === id ? 'on' : ''}"
        @click=${() => (this.filter = id)}>${typeof label === 'function' ? label(days) : label} ${summary[key]}</button>`)}</div>
      ${rows.length
        ? html`<div class="tblwrap"><table>
            <tr><th>Address</th><th>Joined</th><th>Plays as</th><th>Plan</th><th>Last active</th><th>Came from</th></tr>
            ${rows.map((u) => html`<tr>
              <td>${u.email ?? html`<span class="muted">none: imported, not yet claimed</span>`}${u.marketing ? html` <span class="muted" title="Asked for news and tips">✉</span>` : nothing}</td>
              <td class="nw">${day(u.joined)}</td>
              <td>${SITES.filter(([id]) => u.usernames[id]).map(([id, site], i) => html`${i ? html`<br>` : nothing}<a href=${profileUrl(id, u.usernames[id])}
                target="_blank" rel="noopener">${u.usernames[id]}</a> <span class="muted">${site}</span>`)}</td>
              <td>${this.plan(u)}</td>
              <td class="nw">${u.lastActive ? ago(u.lastActive) : dash}</td>
              <td>${cell(from(u.cameFrom))}</td></tr>`)}
          </table></div>`
        : html`<p class="muted" style="margin-top:16px">No accounts match.</p>`}
      ${listed < of ? html`<p class="fine" style="margin-top:10px">The newest ${listed} of ${of} accounts.</p>` : nothing}
      <p class="fine" style="margin-top:10px">Last active is the last time the app checked that account's games, which it does whenever it is open.
        An account that never accepts the terms is deleted after a day.</p>`
  }
}
customElements.define('cb-admin-users', CbAdminUsers)
