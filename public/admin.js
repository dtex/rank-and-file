// Helps the admin screens (routes/admin.js), which work without it: the buttons that copy a campaign's link.
// Each is written hidden, since it can do nothing without this script.
for (const wrap of document.querySelectorAll('[data-copy]')) {
  if (!navigator.clipboard) continue
  const button = wrap.querySelector('button')
  wrap.hidden = false
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(wrap.dataset.copy)
      button.textContent = 'Copied'
    } catch {
      // The link is on the page to copy by hand.
    }
  })
}
