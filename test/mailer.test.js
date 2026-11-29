import assert from 'node:assert/strict'
import test from 'node:test'
import { giftEmail } from '../services/mailer.js'

test('the gift email says how long the membership lasts and links to the app', () => {
  const year = giftEmail({ baseUrl: 'https://example.test', days: 365 })
  assert.match(year.subject, /one year/)
  assert.match(year.text, /lasts one year, counted from the first time you sign in/)
  assert.match(year.text, /https:\/\/example\.test\/app/)
  assert.match(year.html, /href="https:\/\/example\.test\/app"/)
  assert.match(year.html, /teaches chess openings/)

  const queued = giftEmail({ baseUrl: 'https://example.test', days: 90, queued: true })
  assert.match(queued.text, /lasts 90 days, and starts when the one you already have/)
})
