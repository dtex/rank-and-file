// The people who asked for news and tips, as CSV with each one's unsubscribe link:
//   npm run marketing-list > list.csv
// Every marketing email must carry that person's link, plus your postal address.
// Needs the same SESSION_SECRET and BASE_URL as the running app, or the links will not work.
import { createAccounts } from '../services/accounts.js'
import { marketingCsv, marketingList } from '../services/admin.js'
import { loadConfig } from '../services/config.js'
import { createPool } from '../services/db.js'

try {
  process.loadEnvFile()
} catch { /* no .env file */ }

if (!process.env.SESSION_SECRET) {
  console.error('Set SESSION_SECRET to the value the app runs with, or the unsubscribe links will be invalid.')
  process.exit(1)
}
const config = loadConfig()
const pool = createPool()
try {
  const accounts = createAccounts(pool, { secret: config.sessionSecret })
  process.stdout.write(marketingCsv(await marketingList(pool, accounts, config)))
} finally {
  await pool.end()
}
