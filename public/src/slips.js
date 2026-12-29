// Slips and Tips: of the mistakes a chess engine found in the player's recent games, the two kinds that cost most, with a tip for each.
import { html, nothing } from 'lit'
import { View, api, board, day, footer, sideName } from './lib.js'
import './plan.js'

/** While games are still waiting for the engine, look again this often. */
const RECHECK_MS = 15_000
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

class CbSlips extends View {
  static properties = { version: {}, plan: {}, data: { state: true }, error: { state: true }, filters: { state: true }, open: { state: true }, shown: { state: true } }

  constructor() {
    super()
    this.filters = { size: 300, result: 'loss', timeClass: null, side: null }
    this.open = null
    this.shown = new Set()
  }

  willUpdate(changed) {
    // `version` bumps after every sync.
    if (changed.has('version')) this.load()
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    clearTimeout(this.timer)
  }

  async load() {
    clearTimeout(this.timer)
    try {
      const q = new URLSearchParams(Object.entries(this.filters).filter(([, v]) => v))
      this.data = await api(`/api/slips?${q}`)
      this.error = null
      if (this.data.waiting) this.timer = setTimeout(() => this.isConnected && document.visibilityState === 'visible' && this.load(), RECHECK_MS)
    } catch (err) {
      this.error = err.message
    }
  }

  set(change) {
    this.filters = { ...this.filters, ...change }
    this.load()
  }

  toggleBoard(key) {
    const shown = new Set(this.shown)
    shown.has(key) ? shown.delete(key) : shown.add(key)
    this.shown = shown
  }

  /** The two or three sentences at the top: what the figures say, in words. */
  headlines(d) {
    const lines = []
    if (d.losses && d.wereWinning) lines.push(html`In <b>${d.wereWinning}</b> of your last ${plural(d.losses, 'loss', 'losses')} you were ahead by a piece or more at some point in the first 30 moves.`)
    const onTime = d.endings.find((e) => e.label === 'On time')
    if (onTime && d.losses) lines.push(html`<b>${onTime.count}</b> of those losses ended on time.`)
    if (d.firstBlunder) lines.push(html`In the games you lost, the first serious slip came around <b>move ${d.firstBlunder}</b>.`)
    return lines
  }

  filterRow(d) {
    const f = d.filters
    const chip = (on, label, change) => html`<button class="chip ${on ? 'on' : ''}" aria-pressed=${on} @click=${() => this.set(change)}>${label}</button>`
    return html`<div class="filters">
      ${chip(f.result === 'loss', 'Games I lost', { result: 'loss' })}
      ${chip(f.result === 'all', 'All games', { result: 'all' })}
    </div>
    <div class="filters">
      ${d.sizes.map((n) => chip(f.size === n, `Newest ${n}`, { size: n }))}
      ${chip(!f.side, 'Both colors', { side: null })}
      ${chip(f.side === 'w', 'As White', { side: 'w' })}
      ${chip(f.side === 'b', 'As Black', { side: 'b' })}
      ${d.timeClasses.length > 1
        ? html`${chip(!f.timeClass, 'Every type', { timeClass: null })}${d.timeClasses.map((t) => chip(f.timeClass === t, t, { timeClass: t }))}`
        : nothing}
    </div>`
  }

  /** The slips behind one row of the table, for a member; for anyone else, what membership adds. */
  detail(kind) {
    if (!this.data.member) {
      return html`<div class="sliptip">
        <p>Members can open each of these ${plural(kind.count, 'slip')}: the move you played, the move the engine preferred, the position, and a link to the game.</p>
        ${this.plan ? html`<cb-plan .plan=${this.plan}></cb-plan>` : nothing}
      </div>`
    }
    return html`<table class="sliplist">
      <tr><th>Date</th><th>Opponent</th><th>You played</th><th>Better was</th><th></th></tr>
      ${kind.slips.map((s) => {
        const key = `${s.uuid}:${s.move}`
        return html`<tr>
          <td class="nw"><a href=${s.url} target="_blank" rel="noopener">${day(s.end)}</a></td>
          <td class="nw">${s.opponent} <span class="muted">as ${sideName(s.side)}</span></td>
          <td class="nw"><span class="mv">${s.move}</span>${s.whenWinning ? html` <span class="chip bad">when winning</span>` : nothing}</td>
          <td class="nw">${s.best ? html`<span class="mv">${s.best}</span>` : nothing}
            ${s.punished === false ? html` <span class="chip">they missed it</span>` : nothing}</td>
          <td class="nw"><button class="link" aria-expanded=${this.shown.has(key)} @click=${() => this.toggleBoard(key)}>${this.shown.has(key) ? 'Hide' : 'Show'} the position</button></td>
        </tr>
        ${this.shown.has(key)
          ? html`<tr class="sub"><td colspan="5"><figure class="slipfig">${board(s.fen, s.side === 'b')}
              <figcaption>Before <span class="mv">${s.move}</span>, ${sideName(s.side)} to move.
                ${s.best ? html`The engine preferred <span class="mv">${s.best}</span>.` : nothing}
                ${s.reply ? html`It answers your move with <span class="mv">${s.reply}</span>.` : nothing}</figcaption></figure></td></tr>`
          : nothing}`
      })}
    </table>`
  }

  render() {
    if (this.error) return html`<div class="page"><p style="color:var(--bad)">Could not load your slips. ${this.error}</p></div>`
    if (!this.data) return html`<div class="page"><p class="muted">Loading…</p></div>`
    const d = this.data
    const scope = d.filters.result === 'loss' ? plural(d.losses, 'game you lost', 'games you lost') : plural(d.games, 'game')
    return html`<div class="page">
      <div>
        <h2>Slips and Tips</h2>
        <p class="stand">A chess engine reads the first 30 moves of your recent games and marks each move that threw away a real share of your winning chances.
          Below are the two kinds of slip that cost you the most, with one habit that prevents each.</p>
        ${d.waiting ? html`<p class="fine" role="status">${plural(d.waiting, 'game is', 'games are')} still waiting for the engine. This page fills in as it reads them.</p>` : nothing}
        ${d.games ? html`<ul class="heads">${this.headlines(d).map((l) => html`<li>${l}</li>`)}</ul>` : nothing}
        ${this.filterRow(d)}
      </div>
      ${!d.games
        ? html`<p class="muted" style="margin-top:16px">${d.waiting ? 'Nothing has been read yet. Come back in a few minutes.' : 'No games to read yet. Slips appear here a few minutes after a sync brings in your games.'}</p>`
        : !d.kinds.length
          ? html`<p class="muted" style="margin-top:16px">${d.slips ? `The engine found ${plural(d.slips, 'slip')} in ${scope}, but none of a kind it can name.` : `The engine found no slips in ${scope}.`}</p>`
          : html`<div class="tblwrap"><table class="figs">
            <tr><th>${d.kinds.length === 1 ? 'The slip' : `The ${d.kinds.length} slips`} costing you most, of ${plural(d.slips, 'slip')} in ${scope}</th><th class="n" title="Its share of all the winning chances your slips gave away">Share of the damage</th><th class="n">Slips</th><th class="n">Games</th><th class="n" title="How often your opponent's next move made you pay for it">Punished</th></tr>
            ${d.kinds.map((k) => html`<tr>
              <td><b>${k.label}</b>
                <p class="tip"><span class="caps kicker">Tip</span> ${k.tip}</p>
                <button class="link" aria-expanded=${this.open === k.id} @click=${() => (this.open = this.open === k.id ? null : k.id)}>${this.open === k.id ? 'Hide' : 'Show'} the ${plural(k.count, 'slip')}</button></td>
              <td class="n">${k.share}%</td><td class="n">${k.count}</td><td class="n">${k.games}</td><td class="n">${k.punished === null ? '–' : `${k.punished}%`}</td>
            </tr>
            ${this.open === k.id ? html`<tr class="sub"><td colspan="5">${this.detail(k)}</td></tr>` : nothing}`)}
          </table></div>
          <div class="slipcols">
            <div><div class="eyebrow">Where in the game</div>
              <table class="figs"><tr><th>Moves</th><th class="n">Slips</th><th class="n">Per 100 of your moves</th></tr>
                ${d.phases.map((p) => html`<tr><td>${p.label}</td><td class="n">${p.slips}</td><td class="n">${p.per100 ?? '–'}</td></tr>`)}</table></div>
            ${d.endings.length ? html`<div><div class="eyebrow">How your losses ended</div>
              <table class="figs"><tr><th>Ending</th><th class="n">Games</th></tr>
                ${d.endings.map((e) => html`<tr><td>${e.label}</td><td class="n">${e.count}</td></tr>`)}</table></div>` : nothing}
          </div>
          <p class="fine">A slip is a move that cost 20 points or more of your chance of winning, as the engine sees it. ${d.perGame.loss !== null && d.perGame.win !== null
            ? `You average ${d.perGame.loss} a game in losses and ${d.perGame.win} in wins.` : ''}
            The engine reads your newest 300 games, and only finished ones.</p>`}
      ${footer()}
    </div>`
  }
}
customElements.define('cb-slips', CbSlips)
