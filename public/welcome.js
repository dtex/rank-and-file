// Helps the "Where do you play?" page (routes/welcome.js), which works without it. A landing page asks
// for a username before there is an account to keep it on and leaves it in this browser (public/lp.js);
// this puts it in the matching field, then forgets it once the form is sent.
const KEY = 'rf-beta-username'
try {
  const { site, username } = JSON.parse(localStorage.getItem(KEY)) ?? {}
  const field = typeof username === 'string' ? document.getElementById(`welcome-username-${site}`) : null
  // The server puts back what was typed when it refuses a form; that is not written over.
  const untouched = ![...document.querySelectorAll('#welcome-form input[type=text]')].some((input) => input.value)
  if (field && untouched) field.value = username
} catch {
  // Nothing was left, or storage is blocked: the fields start empty.
}
document.getElementById('welcome-form')?.addEventListener('submit', () => {
  try { localStorage.removeItem(KEY) } catch { /* storage is blocked */ }
})
