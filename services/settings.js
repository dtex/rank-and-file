// Saving a user's settings: the accounts to follow, which games count and the advice target.
// Settings and the first-time setup page both save through here.
import { adviceThreshold } from './advice.js'
import { MAX_PLIES } from './chesscom.js'
import { SITES, SITE_IDS, SITE_NAMES, USERNAME, usernamesOf } from './sites.js'
import { TIME_CLASSES } from './store.js'

const refuse = (message, status = 400, extra = {}) => Object.assign(new Error(message), { statusCode: status, ...extra })

/**
 * Save { usernames, timeClasses, ratedOnly, adviceThreshold, reset } for the user `store` belongs to and
 * return the settings as kept. Throws what cannot be saved, as a message for the user. Call it inside
 * `locked(store, …)`.
 */
export async function saveSettings(store, body = {}) {
  const usernames = usernamesOf(body)
  for (const id of SITE_IDS) {
    if (usernames[id] && !USERNAME.test(usernames[id])) {
      throw refuse(`That ${SITES[id].name} username does not look right: use letters, numbers, dashes or underscores.`)
    }
  }
  if (!SITE_IDS.some((id) => usernames[id])) throw refuse(`Enter your username on ${SITE_NAMES.replace(' and ', ' or ')}. One is enough.`)
  const timeClasses = TIME_CLASSES.filter((t) => (body.timeClasses || []).includes(t))
  if (!timeClasses.length) throw refuse('Tick at least one type of game to count.')

  let p = await store.loadProgress()
  const previous = usernamesOf(p.settings)
  // Adding a site keeps everything: its games simply join in. Changing or removing an
  // account does not, because stored games and mission counts belong to the old one.
  if (SITE_IDS.some((id) => previous[id] && usernames[id].toLowerCase() !== previous[id].toLowerCase())) {
    if (body.reset !== true) throw refuse('Changing or removing a username starts over.', 409, { needsReset: true })
    // How the openings are shown is about the person, not the account followed, so it survives.
    const layout = p.settings.openingsLayout
    await store.reset()
    p = await store.loadProgress()
    if (layout) p.settings.openingsLayout = layout
  }
  const wanted = Number(body.adviceThreshold ?? adviceThreshold(p.settings))
  if (!Number.isInteger(wanted) || wanted < 0 || wanted > 100) throw refuse('The advice accuracy target must be a whole number from 0 to 100.')
  // A site added now has no shorter games stored, so its first fetch is not a re-read of older ones.
  for (const id of SITE_IDS) {
    if (usernames[id] && !previous[id]) p.movesStored = { ...p.movesStored, [id]: MAX_PLIES }
  }
  // Settings this form does not show, such as the openings layout, are kept.
  p.settings = { ...p.settings, usernames, timeClasses, ratedOnly: body.ratedOnly !== false, adviceThreshold: wanted }
  await store.saveProgress(p)
  return p.settings
}
