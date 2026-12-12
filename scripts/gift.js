// Gift a membership to an email address.
//   npm run gift -- tester@example.com [--days 365] [--note "beta tester"] [--no-email]
//   npm run gift -- --revoke tester@example.com
//   npm run gift -- --list
// The gift waits for that address: it starts the first time the person uses the app
// while signed in with it, whether or not they have an account yet. They are sent an email
// saying so unless --no-email is given.
import { isEmail, normalizeEmail } from '../services/accounts.js'
import { createPool } from '../services/db.js'
import { loadConfig } from '../services/config.js'
import { grantGift, hasGift, listGifts, revokeGifts } from '../services/entitlement.js'
import { createMailer, giftEmail } from '../services/mailer.js'

try {
  process.loadEnvFile()
} catch { /* no .env file */ }

const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(name)
  return i < 0 ? null : args.splice(i, 2)[1] ?? ''
}
const list = args.includes('--list')
const quiet = args.includes('--no-email')
const revoke = flag('--revoke')
const days = Number(flag('--days') ?? 365)
const note = flag('--note')
const email = normalizeEmail(revoke ?? args.find((a) => !a.startsWith('--')))

if (!list && (!isEmail(email) || !Number.isInteger(days) || days < 1)) {
  console.error('Usage: npm run gift -- <email> [--days 365] [--note "why"] [--no-email]\n       npm run gift -- --revoke <email>\n       npm run gift -- --list')
  process.exit(1)
}

const pool = createPool()
try {
  if (list) {
    const rows = await listGifts(pool)
    const day = (unix) => new Date(unix * 1000).toISOString().slice(0, 10)
    for (const g of rows) {
      const status = { revoked: () => `revoked ${day(g.revoked)}`, waiting: () => 'waiting to be used', ended: () => `ended ${day(g.until)}`, active: () => `active until ${day(g.until)}` }[g.status]()
      console.log(`${g.email}  ${g.days} days  granted ${day(g.granted)}  ${status}${g.note ? `  (${g.note})` : ''}`)
    }
    if (!rows.length) console.log('No gifts yet.')
  } else if (revoke !== null) {
    const n = await revokeGifts(pool, email)
    console.log(n ? `Revoked ${n} gift${n === 1 ? '' : 's'} for ${email}.` : `No gifts in force for ${email}.`)
  } else {
    // A gift already waiting or running means this one starts after it, and the email says so.
    const queued = await hasGift(pool, email)
    await grantGift(pool, { email, days, note })
    console.log(`Gifted ${days} days to ${email}. It starts ${queued ? 'when the gift they already have runs out' : 'when they next use Rank and File signed in with that address'}.`)
    if (!quiet) {
      // The gift stands whether or not the email goes out.
      try {
        const config = loadConfig()
        await createMailer(config).send({ to: email, ...giftEmail({ baseUrl: config.baseUrl, days, queued }) })
        if (config.smtp.host) console.log(`Emailed ${email} to tell them.`)
      } catch (err) {
        console.error(`The gift is saved, but the email to ${email} was not sent: ${err.message}`)
        process.exitCode = 1
      }
    }
  }
} finally {
  await pool.end()
}
