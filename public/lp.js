// The early beta landing page's form (routes/site.js). It asks for the same emailed sign-in link the
// app's own sign-in does. The username is kept in this browser, because there is no account to put it
// on yet; the app's welcome screen picks it up after the link is followed (public/src/account.js).
// The page's address goes with the request, so the account it creates records which ad led here
// (cameFrom in services/accounts.js): ?utm_source=…&utm_medium=…&utm_campaign=…&utm_content=…
const page = location.pathname + location.search

// Tell the server the page was opened, so click-throughs can be counted beside sign-ups. It keeps a
// total for the day and nothing about the visitor. Reloading or coming back to the page is not a new click.
const arrival = performance.getEntriesByType?.('navigation')[0]?.type
if (arrival !== 'reload' && arrival !== 'back_forward') {
  fetch('/lp/visit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page }), keepalive: true }).catch(() => {})
}

const form = document.getElementById('beta-form')
const error = document.getElementById('beta-error')
const after = document.getElementById('beta-after')
const button = form.querySelector('button')

form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const { email, username, site } = Object.fromEntries(new FormData(form))
  error.hidden = true
  button.disabled = true
  try {
    const res = await fetch('/auth/magic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, page }) })
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'That did not work. Try again in a moment.')
    try {
      localStorage.setItem('rf-beta-username', JSON.stringify({ site, username: username.trim() }))
    } catch {
      // Storage can be blocked; the app asks for the username again.
    }
    form.hidden = true
    after.hidden = false
    after.focus()
  } catch (err) {
    error.textContent = err.message
    error.hidden = false
    button.disabled = false
  }
})
