// The Missions screen, where the app opens: the opening being worked on for each color,
// any advice missions running beside them, and the parked missions that can be resumed.
import { html, nothing } from 'lit'
import { View, board, footer, pips, sideName, switchMission } from './lib.js'

class CbMissions extends View {
  static properties = {
    state: { attribute: false },
    error: { state: true },
    busy: { state: true },
  }

  async resume(id) {
    this.busy = true
    this.error = ''
    try {
      await switchMission(this, this.state, { id })
    } catch (err) {
      this.error = err.message
    } finally {
      this.busy = false
    }
  }

  /** The opening mission for one color, or why there is none. */
  renderOpening(side) {
    const { active } = this.state.missions[side]
    if (!active) {
      return html`<p class="as"><span class="caps who">As ${sideName(side)}</span>${this.state.plan.atLimit
        ? `Your next ${sideName(side)} opening needs a membership.`
        : `No ${sideName(side)} openings left to uncover from here.`}</p>`
    }
    return html`<a class="as mis" href="#opening-${active.id}">
      ${board(active.fen, side === 'b')}
      <span>
        <span class="caps who">As ${sideName(side)}</span>
        <h4>${active.name}</h4><span class="mv">${active.moves}</span>
        <span class="ct"><b>${active.count}<small>/${active.target}</small></b>${pips(active.count, active.target)}</span>
        <span class="note">Reach this position ${active.target} times as ${sideName(side)}.
          ${active.reach.of ? `You got here in ${active.reach.reached} of your last ${active.reach.of} ${sideName(side)} games.` : ''}</span>
      </span>
    </a>`
  }

  /** A "follow the advice" mission, started when recent games in an opening fall below the target. */
  renderAdvice(m) {
    return html`<a class="as mis" href="#opening-${m.id}">
      ${board(m.fen, m.side === 'b')}
      <span>
        <span class="caps who">Follow the advice · as ${sideName(m.side)}</span>
        <h4>${m.name}</h4>
        <span class="ct"><b>${m.current}<small>%</small></b></span>
        <span class="note">The average of your last ${m.of} games here. Bring it back up to ${m.threshold}%.</span>
      </span>
    </a>`
  }

  render() {
    const { missions } = this.state
    const parked = [...missions.w.parked, ...missions.b.parked]
    return html`<div class="page"><div>
      <h2>Missions</h2>
      <p class="stand">What you are working on now. A game counts when it reaches a mission's position, and finishing a mission uncovers a new opening.</p>
      ${this.error ? html`<p style="color:var(--bad)">${this.error}</p>` : nothing}
      <h3 class="rule">Opening missions</h3>
      <div class="mlist">${this.renderOpening('w')}${this.renderOpening('b')}</div>
      ${missions.advice.length
        ? html`<h3 class="rule">Advice missions</h3>
            <div class="mlist">${missions.advice.map((m) => this.renderAdvice(m))}</div>`
        : nothing}
      ${parked.length
        ? html`<h3 class="rule">Parked</h3>
            ${parked.map((p) => html`<div class="row res">
              <span><a href="#opening-${p.id}"><b>${p.name}</b></a> as ${sideName(p.side)}, ${p.count} of ${p.target}</span>
              <button class="link" ?disabled=${this.busy} @click=${() => this.resume(p.id)}>Resume</button></div>`)}`
        : nothing}
    </div>${footer()}</div>`
  }
}
customElements.define('cb-missions', CbMissions)
