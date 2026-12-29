// Postgres storage. Everything a user's missions depend on is reached through
// a store bound to that user, so one user's request can never touch another's rows.
import { withTx } from './db.js'
import { MAX_PLIES } from './chesscom.js'
import { usernamesOf } from './sites.js'

export const DEFAULT_SETTINGS = {
  // The accounts to follow, one per site. Both empty until the user has told us; one is enough.
  usernames: { chesscom: '', lichess: '' },
  timeClasses: ['blitz', 'rapid', 'daily'],
  ratedOnly: true,
  adviceThreshold: 70,
  // How the Openings screen shows the openings, chosen separately for each kind of device.
  openingsLayout: { desktop: 'map', mobile: 'outline' },
}

export const LAYOUT_DEVICES = ['desktop', 'mobile']
export const LAYOUTS = ['map', 'outline']

/** The layout chosen for each kind of device, with the default for any not chosen yet. */
export function openingsLayout(settings) {
  return { ...DEFAULT_SETTINGS.openingsLayout, ...settings?.openingsLayout }
}

export function newProgress(now = Math.floor(Date.now() / 1000)) {
  return {
    version: 1,
    createdAt: now,
    settings: structuredClone(DEFAULT_SETTINGS),
    missions: {},
    slots: { w: null, b: null },
    events: [],
    lastSync: null,
    // How many plies of each game were kept when each site was last fetched in full.
    movesStored: { chesscom: MAX_PLIES, lichess: MAX_PLIES },
  }
}

/** Every type of game a player can choose to count, fastest first. */
export const TIME_CLASSES = ['bullet', 'blitz', 'rapid', 'daily']

/** What `movesStored` means where progress has none: the limit before it was recorded. */
const PLIES_BEFORE = 30

/**
 * The followed sites whose stored games were trimmed shorter than games are now.
 * Their next sync fetches the games again to lengthen them.
 */
export function sitesBehind(progress) {
  return Object.entries(usernamesOf(progress.settings))
    .filter(([site, name]) => name && (progress.movesStored?.[site] ?? PLIES_BEFORE) < MAX_PLIES)
    .map(([site]) => site)
}

/** Progress saved before Lichess was supported has a single `username`, which was the chess.com one. */
function upToDate(progress) {
  const { username, ...settings } = progress.settings ?? {}
  progress.settings = { ...settings, usernames: usernamesOf(progress.settings) }
  return progress
}

/**
 * Insert games that are not stored yet, inside a transaction. A game already stored is
 * replaced only by a copy with more moves, and keeps its verdict: verdicts depend on the
 * opening, which the shorter copy already held. Returns { added, lengthened }: the games
 * that were new, and how many stored games got longer.
 */
async function insertGames(db, userId, games) {
  const added = []
  let lengthened = 0
  for (const g of games) {
    const { verdict = null, ...data } = g
    const res = await db.query(
      `insert into games (user_id, uuid, ended_at, data, verdict) values ($1, $2, $3, $4, $5)
       on conflict (user_id, uuid) do update set data = excluded.data
         where jsonb_array_length(games.data->'moves') < jsonb_array_length(excluded.data->'moves')
       returning (xmax = 0) as inserted`,
      [userId, g.uuid, g.end, JSON.stringify(data), verdict && JSON.stringify(verdict)],
    )
    if (!res.rowCount) continue
    if (res.rows[0].inserted) added.push(g)
    else lengthened++
  }
  return { added, lengthened }
}

const toGame = (row) => (row.verdict ? { ...row.data, verdict: row.verdict } : row.data)

export function createStore(pool) {
  return {
    pool,
    /**
     * The next games for the chess engine, newest first across all users, as [{ userId, game }].
     * A game is waiting when it is standard chess of at least `minPlies`, among its user's newest
     * `perUser` such games, and has no reading at this `version` that covers all its moves.
     * `userId` narrows it to one user's games.
     */
    async nextToAnalyse({ version, perUser, minPlies, limit = 20, userId = null }) {
      const { rows } = await pool.query(
        `select g.user_id, g.data from (
           select user_id, uuid, data, ended_at, row_number() over (partition by user_id order by ended_at desc, uuid desc) as n
           from games
           where data->>'rules' = 'chess' and data->'customStart' is null and jsonb_array_length(data->'moves') >= $3
             and ($5::uuid is null or user_id = $5)
         ) g left join game_analysis a on a.user_id = g.user_id and a.uuid = g.uuid
         where g.n <= $2 and (a.uuid is null or a.version < $1 or a.plies < jsonb_array_length(g.data->'moves'))
         order by g.ended_at desc limit $4`,
        [version, perUser, minPlies, limit, userId],
      )
      return rows.map((r) => ({ userId: r.user_id, game: r.data }))
    },
    /** The storage of one user. */
    forUser(userId) {
      return {
        userId,
        async loadProgress() {
          const { rows } = await pool.query('select data from progress where user_id = $1', [userId])
          return rows[0] ? upToDate(rows[0].data) : newProgress()
        },
        async saveProgress(p) {
          await pool.query(
            `insert into progress (user_id, data) values ($1, $2)
             on conflict (user_id) do update set data = excluded.data, updated_at = now()`,
            [userId, JSON.stringify(p)],
          )
        },
        /** chess.com months already fetched, as { '2026-11': etag | null }. */
        async loadMonths() {
          const { rows } = await pool.query('select month, etag from archive_months where user_id = $1', [userId])
          return Object.fromEntries(rows.map((r) => [r.month, r.etag]))
        },
        /** Record a fetched month. Returns { added, lengthened }, as insertGames does. */
        async saveMonth(month, games, etag = null) {
          return withTx(pool, async (db) => {
            const saved = await insertGames(db, userId, games)
            await db.query(
              `insert into archive_months (user_id, month, etag) values ($1, $2, $3)
               on conflict (user_id, month) do update set etag = coalesce(excluded.etag, archive_months.etag)`,
              [userId, month, etag],
            )
            return saved
          })
        },
        /** Store games from a site that is not fetched by month. Returns { added, lengthened }. */
        async saveGames(games) {
          if (!games.length) return { added: [], lengthened: 0 }
          return withTx(pool, (db) => insertGames(db, userId, games))
        },
        /** When the newest stored game from `site` started, in unix seconds, or null with none stored. */
        async latestStart(site) {
          const { rows } = await pool.query(
            `select max((data->>'start')::bigint) as start from games where user_id = $1 and data->>'site' = $2`,
            [userId, site],
          )
          return rows[0].start === null ? null : Number(rows[0].start)
        },
        /** Every stored game, oldest first. */
        async loadAllGames() {
          const { rows } = await pool.query('select data, verdict from games where user_id = $1 order by ended_at, uuid', [userId])
          return rows.map(toGame)
        },
        /** Write back the verdicts of games that have just been judged. */
        async saveVerdicts(games) {
          if (!games.length) return
          await withTx(pool, async (db) => {
            for (const g of games) {
              await db.query('update games set verdict = $3 where user_id = $1 and uuid = $2', [userId, g.uuid, JSON.stringify(g.verdict)])
            }
          })
        },
        /** What the engine made of this user's newest `limit` games, as a Map of game uuid -> { evals, at }: `at` is when it was read. */
        async loadAnalyses(limit = 400) {
          const { rows } = await pool.query(
            `select a.uuid, a.evals, a.analysed_at from game_analysis a join games g on g.user_id = a.user_id and g.uuid = a.uuid
             where a.user_id = $1 order by g.ended_at desc limit $2`,
            [userId, limit],
          )
          return new Map(rows.map((r) => [r.uuid, { evals: r.evals, at: r.analysed_at.getTime() }]))
        },
        /** Record the engine's reading of one game, replacing an older one. Nothing is written if the game has gone. */
        async saveAnalysis(uuid, { version, plies, evals }) {
          await pool.query(
            `insert into game_analysis (user_id, uuid, version, plies, evals)
             select $1, $2, $3, $4, $5 where exists (select 1 from games where user_id = $1 and uuid = $2)
             on conflict (user_id, uuid) do update set version = excluded.version, plies = excluded.plies, evals = excluded.evals, analysed_at = now()`,
            [userId, uuid, version, plies, JSON.stringify(evals)],
          )
        },
        /** Delete every stored game and all progress. Used when a username changes. */
        async reset() {
          await withTx(pool, async (db) => {
            await db.query('delete from games where user_id = $1', [userId])
            await db.query('delete from archive_months where user_id = $1', [userId])
            await db.query('delete from progress where user_id = $1', [userId])
          })
        },
      }
    },
  }
}

export function monthKey(unixSeconds) {
  const d = new Date(unixSeconds * 1000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** Serialize work per key, so two requests from one user cannot interleave their read-change-write. */
const chains = new Map()
export function withLock(key, fn) {
  const prev = chains.get(key) ?? Promise.resolve()
  const run = prev.then(fn, fn)
  const tail = run.catch(() => {})
  chains.set(key, tail)
  tail.then(() => chains.get(key) === tail && chains.delete(key))
  return run
}
