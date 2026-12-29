import { html, LitElement, nothing } from 'lit'

/** Components render into the page itself so one stylesheet covers everything. */
export class View extends LitElement {
  createRenderRoot() {
    return this
  }
}

/** Where the app lives; the marketing site has the root. Keep in step with services/site.js. */
export const APP_PATH = '/app'
/** Sign-in and the steps before the app opens: pages from the server, which sends each visitor to the right one. */
export const LOGIN_PATH = '/login'
export const WELCOME_PATH = '/welcome'

/** The sites games are read from, in the order they are listed. Keep in step with services/sites.js. */
export const SITES = [['chesscom', 'chess.com'], ['lichess', 'lichess.org']]
export const siteName = (id) => SITES.find(([s]) => s === id)?.[1] ?? id

const PROFILE = { chesscom: 'https://www.chess.com/member/', lichess: 'https://lichess.org/@/' }
/** A player's public page on the site their games come from. */
export const profileUrl = (site, username) => PROFILE[site] + encodeURIComponent(username)

/** Light, dark, or whatever the system says. Kept in this browser, so it also covers the pages outside the app. */
export const THEMES = [['system', 'Match my system'], ['light', 'Light'], ['dark', 'Dark']]

export function getTheme() {
  try {
    const t = localStorage.getItem('rf-theme')
    return t === 'light' || t === 'dark' ? t : 'system'
  } catch {
    return 'system'
  }
}

export function setTheme(theme) {
  if (theme === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  try {
    theme === 'system' ? localStorage.removeItem('rf-theme') : localStorage.setItem('rf-theme', theme)
  } catch {
    // Storage can be blocked; the choice then lasts until the page is closed.
  }
}

/** The name and what it stands for, shown together wherever the app introduces itself. */
export const TAGLINE = 'Chess training for the rest of us'

/** The footer's copyright line, as the site's pages have it (services/site.js). */
export const COPYRIGHT = '© 2026 Rank and File'

/**
 * The foot of an app page: the site's footer as a landing page has it, with the legal pages alone.
 * They open in a new tab, so the app stays where it was.
 */
export const footer = () => html`<footer class="foot">
  <nav class="caps" aria-label="Footer"><a href="/privacy" target="_blank" rel="noopener">Privacy</a><a href="/terms" target="_blank" rel="noopener">Terms</a></nav>
  <p>Rank and File is a study aid for after your games. It is not affiliated with or endorsed by chess.com or lichess.org.</p>
  <p class="copy">${COPYRIGHT}</p>
</footer>`

/** The name as the masthead sets it. */
export const wordmark = (href) => html`<a class="brand" href=${href} aria-label="Rank and File">Rank <em>&amp;</em> File</a>`

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    // A session that has ended sends the whole app back to sign-in.
    if (res.status === 401 && path.startsWith('/api/')) window.dispatchEvent(new Event('cb-signed-out'))
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { data, status: res.status })
  }
  return data
}

/** Resume a parked mission, then hand the new state to the app, marking any opening that uncovered. */
export async function switchMission(host, state, body) {
  const before = new Set(state.nodes.map((n) => n.id))
  const next = await api('/api/missions/switch', { method: 'POST', body })
  const fresh = next.nodes.filter((n) => !before.has(n.id)).map((n) => n.id)
  host.dispatchEvent(new CustomEvent('cb-state', { detail: { state: next, fresh }, bubbles: true }))
}

// Solid glyphs for both colors; CSS colors them. ︎ stops the pawn rendering as an emoji.
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }

/** A board drawn from the piece-placement part of a FEN. `flip` shows it from Black's side. */
export function board(fen, flip = false) {
  const cells = []
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push({ r, f: f++, p: '' })
      else cells.push({ r, f: f++, p: ch })
    }
  })
  if (flip) cells.reverse()
  return html`<div class="board" role="img" aria-label="Chess position">${cells.map((c) => {
    const white = c.p && c.p === c.p.toUpperCase()
    return html`<i class="${(c.r + c.f) % 2 ? 'd' : ''} ${white ? 'w' : ''}">${c.p ? GLYPH[c.p.toLowerCase()] + '︎' : ''}</i>`
  })}</div>`
}

export const sideName = (s) => (s === 'w' ? 'White' : 'Black')

/** Progress as a row of dots, one per game the mission asks for. */
export const pips = (n, of) => html`<span class="pips" role="img" aria-label="${n} of ${of}">${Array.from({ length: of }, (_, i) => html`<i class=${i < n ? 'on' : ''}></i>`)}</span>`

/** An opening as a captioned diagram: its tile on the map and in lists. */
export function tile(n, { fresh = false, style = '' } = {}) {
  const word = ['parked', 'hidden', 'locked'].includes(n.status) ? n.status : ''
  return html`<a class="node ${n.status} ${fresh ? 'fresh' : ''}" style=${style} href="#opening-${n.id}" draggable="false">
    ${board(n.fen, n.side === 'b')}
    <span class="mvn">${n.lastMove}</span>
    <span class="nm">${n.name}</span>
    <span class="pr caps">${pips(n.count, n.target)}${word}${n.adviceMission
      ? html`<span class="flag" title="Advice mission: follow this opening's ideas more closely">!</span>` : nothing}</span>
  </a>`
}
export const dot = (s) => html`<span class="dot ${s}" title="${sideName(s)}"></span>`

export function ago(unix) {
  if (!unix) return 'never'
  const s = Math.max(0, Date.now() / 1000 - unix)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

export function day(unix) {
  return new Date(unix * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function longDay(unix) {
  return new Date(unix * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}

export const resultWord = { win: 'Win', loss: 'Loss', draw: 'Draw' }
/** The same results as a sentence would put them: "Won as White". */
export const resultVerb = { win: 'Won', loss: 'Lost', draw: 'Drew' }

/** Advice accuracy as a figure, colored when it is below the target. */
export function accuracy(score, threshold) {
  return html`<b class="acc ${score >= threshold ? 'ok' : 'bad'}">${score}%</b>`
}

const MARK = { pass: '✓', partial: '◐', fail: '✗', na: '–' }
const MARK_WORD = { pass: 'Followed', partial: 'Partly followed', fail: 'Not followed', na: 'Did not come up' }

/** One game's advice, idea by idea, for each opening it reached. */
export function adviceDetail(advice, threshold) {
  return html`<div class="advice">${advice.openings.map((o) => html`<div>
    <div class="row"><a href="#opening-${o.id}"><b>${o.name}</b></a>
      ${o.score === null ? html`<span class="muted">none of its advice came up</span>` : accuracy(o.score, threshold)}</div>
    <ul class="marks">${o.checks.map((c) => html`<li class=${c.status}>
      <span class="mark" title=${MARK_WORD[c.status]}>${MARK[c.status]}</span>
      <span>${c.text}${c.note ? html` <span class="mv muted">${c.note}</span>` : nothing}</span></li>`)}</ul>
  </div>`)}</div>`
}

/** The verdict chip and its explanation, shared by the sidebar and the game log. */
export function verdict(v, { short = false } = {}) {
  switch (v.type) {
    case 'counted':
      return html`<span class="chip ok">Counted${short ? '' : ` · ${v.nodeName} ${v.count}/${v.target}`}</span>`
    case 'opponent_left':
      return short
        ? html`<span class="chip">Opp. left <span class="mv">${v.move}</span></span>`
        : html`<span class="chip">Opponent left the line</span> <span class="mv">${v.move}</span>, ${v.nodeName} needs <span class="mv">${v.expected}</span>`
    case 'you_left':
      return short
        ? html`<span class="chip bad">You left <span class="mv">${v.move}</span></span>`
        : html`<span class="chip bad">You left the line</span> <span class="mv">${v.move}</span>, ${v.nodeName} needs <span class="mv">${v.expected}</span>`
    case 'ended_early':
      return html`<span class="chip">Ended early</span>${short ? '' : ` before reaching ${v.nodeName}`}`
    case 'not_eligible':
      return html`<span class="chip">Not eligible</span>${short ? '' : ` ${v.reason}`}`
    case 'before_mission':
      return html`<span class="chip">Too early</span>${short ? '' : ` finished before ${v.nodeName} became your mission`}`
    case 'no_mission':
      return html`<span class="chip">No mission</span>${short ? '' : ' nothing active for this color'}`
    case 'history':
      return html`<span class="chip">Before you started</span>`
    default:
      return html`<span class="chip">Not judged yet</span>`
  }
}
