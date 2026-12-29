// The account section of Settings. Signing in, the consent step and first-time setup are pages from the server (routes/auth.js, routes/welcome.js).
import { html, nothing } from 'lit'
import { APP_PATH, View, api } from './lib.js'

const legal = html`<a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and
  <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>`

const METHOD = {
  chesscom: 'Chess.com', lichess: 'lichess.org', google: 'Google', apple: 'Apple', microsoft: 'Microsoft',
  facebook: 'Facebook', github: 'GitHub', linkedin: 'LinkedIn', x: 'X', email: 'Email link',
}

/** Email, sign-in methods, email preferences, data download and deletion. */
class CbAccount extends View {
  static properties = { me: { attribute: false }, msg: { state: true }, error: { state: true }, confirmDelete: { state: true }, busy: { state: true } }

  async run(fn) {
    this.msg = this.error = ''
    this.busy = true
    try {
      await fn()
    } catch (err) {
      this.error = err.message
    } finally {
      this.busy = false
    }
  }

  changeEmail(e) {
    e.preventDefault()
    const input = this.querySelector('#acct-email')
    return this.run(async () => {
      const res = await api('/api/account/email', { method: 'POST', body: { email: input.value } })
      this.msg = `If that address is free, a confirmation link is on its way to it. It expires in ${res.minutes} minutes.`
      input.value = ''
    })
  }

  setMarketing(on) {
    return this.run(async () => {
      await api('/api/account/marketing', { method: 'PUT', body: { on } })
      this.dispatchEvent(new CustomEvent('cb-me', { bubbles: true }))
    })
  }

  signOut() {
    return this.run(async () => {
      await api('/auth/logout', { method: 'POST' })
      location.replace(APP_PATH)
    })
  }

  remove() {
    return this.run(async () => {
      await api('/api/account', { method: 'DELETE' })
      location.replace(APP_PATH)
    })
  }

  render() {
    const me = this.me
    if (!me) return nothing
    return html`<div class="form">
      <h3>Account</h3>
      <div>Signed in as <b>${me.email}</b>
        <div class="muted">Sign-in methods used: ${me.methods.map((m) => METHOD[m] ?? m).join(', ') || 'none yet'}.
          Any method that confirms this address opens this account.</div></div>
      <form class="stack" @submit=${(e) => this.changeEmail(e)}>
        <label>Change email address
          <input id="acct-email" type="email" required autocomplete="email" placeholder="new address"></label>
        <div><button ?disabled=${this.busy}>Send confirmation link</button></div>
      </form>
      <label class="check"><input id="acct-marketing" type="checkbox" .checked=${me.marketing} ?disabled=${this.busy}
        @change=${(e) => this.setMarketing(e.target.checked)}> <span>${me.consentText.marketing}</span></label>
      ${this.msg ? html`<p class="muted" style="margin:0" role="status">${this.msg}</p>` : nothing}
      ${this.error ? html`<p style="color:var(--bad);margin:0" role="alert">${this.error}</p>` : nothing}
      <div class="row">
        <a class="btn" href="/api/account/export" download>Download my data</a>
        <button ?disabled=${this.busy} @click=${() => this.signOut()}>Sign out</button>
        <span class="sp"></span>
        ${this.confirmDelete ? nothing : html`<button class="link" style="color:var(--bad)" @click=${() => (this.confirmDelete = true)}>Delete account…</button>`}
      </div>
      ${this.confirmDelete
        ? html`<div class="mcard ask" style="margin:0">
            <p>This permanently deletes your account: your email address, games, missions and consent records. It cannot be undone.</p>
            <div class="row"><button class="pri" style="background:var(--bad);border-color:var(--bad);color:var(--bg)" ?disabled=${this.busy} @click=${() => this.remove()}>Delete my account</button>
              <button @click=${() => (this.confirmDelete = false)}>Cancel</button></div>
          </div>`
        : nothing}
      <p class="muted" style="margin:0">${legal}</p>
    </div>`
  }
}
customElements.define('cb-account', CbAccount)
