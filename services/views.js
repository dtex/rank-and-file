// Shapes data for the browser. Nothing about a hidden opening leaves the server
// except that it exists, which color owns it, and what it hangs off. Admins are
// the exception: with `admin` set, the views show hidden openings in full.
import { createHash } from 'node:crypto'
import { FREE_OPENINGS, candidates, isUncovered, uncoveredCount } from './missions.js'
import { ADVICE_WINDOW, adviceHistory, adviceThreshold, average, gameAdvice, playedSince } from './advice.js'
import { describeAccounts, gameSite, usernamesOf } from './sites.js'
import { TIME_CLASSES, openingsLayout, sitesBehind } from './store.js'
import { BAND, TREND_WINDOW, ratingBands, scoreTrend, struggling } from './stats.js'
import { deepestNode, deviation, formatMove, ineligibleReason, reached, userResult, userSide } from './matcher.js'

/** Opaque id for a fog tile, so the real id (which names the opening) is not exposed. */
export const fogId = (id) => createHash('sha1').update(`fog:${id}`).digest('hex').slice(0, 10)

function movesText(node) {
  return node.plies.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(' ')
}

/** The moves between an opening and its parent that are not openings themselves, like 1.e3 on the way to 1...e5. */
function skippedMoves(tree, node) {
  const from = tree.byId.get(node.parent)?.depth ?? 0
  return node.plies.slice(from, -1).map((san, i) => formatMove(from + i + 1, san))
}

function nodeView(node, progress) {
  const m = progress.missions[node.id]
  return {
    id: node.id,
    parent: node.parent,
    name: node.name,
    side: node.side,
    moves: movesText(node),
    lastMove: node.depth ? formatMove(node.depth, node.plies.at(-1)) : '',
    fen: node.fen,
    eco: node.eco ?? null,
    target: node.target,
    status: m ? m.status : 'start',
    count: m ? m.games.length : 0,
    adviceMission: progress.advice?.missions[node.id]?.status === 'active',
  }
}

/** Games where the user had this opening's color and the game was eligible, oldest first. */
function sideGames(node, games, settings) {
  return games.filter((g) => userSide(g, settings) === node.side && !ineligibleReason(g, settings))
}

/** How often recent games of the right color got to this opening. */
export function reachRate(node, games, settings, lastN = 50) {
  const pool = sideGames(node, games, settings).slice(-lastN)
  return { reached: pool.filter((g) => reached(node, g)).length, of: pool.length }
}

function formatTimeControl(game) {
  const tc = game.timeControl || ''
  const daily = tc.match(/^1\/(\d+)$/)
  if (daily) {
    const days = Math.round(Number(daily[1]) / 86400)
    return `${days} day${days === 1 ? '' : 's'}/move`
  }
  const [base, inc] = tc.split('+').map(Number)
  if (!base) return tc
  const mins = base >= 60 ? `${+(base / 60).toFixed(1)}` : `${base}s`
  return base >= 60 ? `${mins}+${inc || 0}` : `${mins}+${inc || 0}`
}

/** A game's advice accuracy with the wording of each idea filled in. Only uncovered openings appear. */
function adviceView(game, tree, progress, onlyNode = null) {
  const a = gameAdvice(tree, progress, game)
  if (!a) return null
  const openings = a.openings
    .filter((o) => !onlyNode || o.id === onlyNode)
    .map((o) => {
      const node = tree.byId.get(o.id)
      return { id: o.id, name: node.name, score: o.score, checks: o.checks.map((c) => ({ text: node.advice[c.idea].text, status: c.status, note: c.note })) }
    })
  return { score: onlyNode ? openings[0]?.score ?? null : a.score, openings }
}

/** Progress of an advice mission: where the average of the last few games stands against the target it has to reach. */
function adviceMissionView(node, progress, history) {
  const m = progress.advice?.missions[node.id]
  if (!m) return null
  return {
    status: m.status, startAverage: m.average, threshold: adviceThreshold(progress.settings), of: ADVICE_WINDOW,
    played: m.status === 'active' ? playedSince(history, m) : 0, current: average(history.slice(-ADVICE_WINDOW)),
  }
}

function gameView(game, tree, progress, adviceFor = null) {
  const side = userSide(game, progress.settings)
  const opp = side === 'w' ? game.black : game.white
  const deepest = game.moves.length ? deepestNode(tree, game) : null
  const v = game.verdict ?? { type: 'pending' }
  return {
    uuid: game.uuid,
    url: game.url,
    end: game.end,
    side,
    opponent: opp.name,
    opponentRating: opp.rating,
    site: gameSite(game),
    timeClass: game.timeClass,
    timeControl: formatTimeControl(game),
    result: side ? userResult(game, side) : null,
    opening: !deepest ? null : isUncovered(progress, deepest.id) ? { id: deepest.id, name: deepest.name } : { hidden: true },
    verdict: { ...v, nodeName: v.node ? tree.byId.get(v.node)?.name : undefined },
    advice: adviceView(game, tree, progress, adviceFor),
  }
}

/** How each idea of an opening fared over its last few scored games. */
function ideaStats(node, history) {
  const recent = history.slice(-ADVICE_WINDOW)
  return node.advice.map((a, idea) => {
    const seen = recent.map((h) => h.checks.find((c) => c.idea === idea)).filter((c) => c && c.score !== null)
    return { text: a.text, checked: !!a.check, followed: seen.filter((c) => c.status === 'pass').length, of: seen.length }
  })
}

/** The ideas followed in fewer than all of the recent games where they came up, worst first. */
function missedIdeas(node, history) {
  return ideaStats(node, history)
    .filter((i) => i.of && i.followed < i.of)
    .sort((a, b) => a.followed / a.of - b.followed / b.of)
}

/** The plan as the browser needs it. `limit` is null when there is none. */
export function planView(plan, progress = null) {
  const { limit, ...rest } = plan
  const out = { ...rest, limit: plan.subscribed ? null : limit, freeOpenings: FREE_OPENINGS }
  if (progress) {
    out.uncovered = uncoveredCount(progress)
    out.atLimit = !plan.subscribed && out.uncovered >= plan.limit
    out.locked = Object.values(progress.missions).filter((m) => m.status === 'locked').length
  }
  return out
}

export function stateView(tree, progress, games, plan = { subscribed: true, source: null, until: null, limit: Infinity }, admin = false) {
  const nodes = [nodeView(tree.root, progress)]
  for (const n of tree.nodes) {
    if (!isUncovered(progress, n.id)) continue
    // Set where the player scores badly against stronger opponents: the outline marks it with the figure.
    const { stronger } = ratingBands(n, games, progress.settings)
    // `via` lets the map give each skipped move a column of its own, so every column is one turn.
    nodes.push({ ...nodeView(n, progress), via: skippedMoves(tree, n), struggling: struggling({ stronger }) ? { score: stronger.score, games: stronger.games } : null })
  }
  // An admin's tiles carry the real id, so they can link to the opening's page.
  const fog = candidates(tree, progress).map((n) => ({ fid: fogId(n.id), parent: n.parent, side: n.side, skip: skippedMoves(tree, n).length, ...(admin ? { id: n.id } : {}) }))

  const missions = {}
  for (const side of ['w', 'b']) {
    const id = progress.slots[side]
    const node = id ? tree.byId.get(id) : null
    missions[side] = {
      active: node ? { ...nodeView(node, progress), reach: reachRate(node, games, progress.settings) } : null,
      parked: Object.entries(progress.missions)
        .filter(([, m]) => m.side === side && m.status === 'parked')
        .map(([pid]) => nodeView(tree.byId.get(pid), progress)),
    }
  }

  // Advice missions run beside the two opening missions.
  missions.advice = tree.nodes
    .filter((n) => isUncovered(progress, n.id) && progress.advice?.missions[n.id]?.status === 'active')
    .map((n) => ({ ...nodeView(n, progress), ...adviceMissionView(n, progress, adviceHistory(tree, progress, games, n)) }))

  const events = progress.events
    // An event about an opening that has since been locked would name it.
    .filter((e) => !e.seen && isUncovered(progress, e.node) && (!e.next || isUncovered(progress, e.next)))
    .map((e) => {
      if (e.type !== 'completed') {
        const node = tree.byId.get(e.node)
        const missed = e.type === 'advice_started' ? missedIdeas(node, adviceHistory(tree, progress, games, node).filter((h) => h.game.end <= e.at)) : []
        return { id: e.id, type: e.type, at: e.at, node: nodeView(node, progress), average: e.average, threshold: e.threshold, of: ADVICE_WINDOW, missed }
      }
      const next = e.next ? tree.byId.get(e.next) : null
      return {
        id: e.id,
        type: e.type,
        at: e.at,
        node: nodeView(tree.byId.get(e.node), progress),
        paywall: !!e.paywall && !plan.subscribed,
        next: next && {
          ...nodeView(next, progress),
          blurb: next.blurb,
          reach: reachRate(next, games, progress.settings),
          isActive: progress.slots[next.side] === next.id,
        },
      }
    })

  const recent = games.filter((g) => g.verdict && g.verdict.type !== 'history').slice(-5).reverse()
  return {
    accounts: describeAccounts(progress.settings),
    usernames: usernamesOf(progress.settings),
    adviceThreshold: adviceThreshold(progress.settings),
    openingsLayout: openingsLayout(progress.settings),
    lastSync: progress.lastSync,
    catchingUp: catchingUp(progress),
    plan: planView(plan, progress),
    nodes,
    fog,
    missions,
    events,
    latest: recent.map((g) => gameView(g, tree, progress)),
    totals: { uncovered: nodes.length - 1, openings: tree.nodes.length - 1, done: nodes.filter((n) => n.status === 'done').length },
  }
}

function byRatingView(node, games, settings) {
  const bands = ratingBands(node, games, settings)
  return { ...bands, band: BAND, struggling: struggling(bands) }
}

function trendView(node, games, settings) {
  const t = scoreTrend(node, games, settings)
  return t && { ...t, window: TREND_WINDOW }
}

/**
 * Set while the next sync has older games to fetch again, which makes it slow. `site` names
 * the one site that is behind when the user follows another that is not.
 */
function catchingUp(progress) {
  const behind = sitesBehind(progress)
  if (!behind.length) return null
  const followed = Object.values(usernamesOf(progress.settings)).filter(Boolean).length
  return { site: behind.length < followed ? behind[0] : null }
}

export function gamesView(tree, progress, games, limit = 300) {
  const list = games.slice(-limit).reverse().map((g) => gameView(g, tree, progress))
  return { games: list, total: games.length, adviceThreshold: adviceThreshold(progress.settings) }
}

/**
 * "Your record here" over `games`: how often the player's games of the opening's color reached
 * it, how those went, and where the rest went instead.
 */
function recordStats(node, games, settings) {
  const pool = sideGames(node, games, settings)
  const hit = pool.filter((g) => reached(node, g))
  const record = { win: 0, draw: 0, loss: 0 }
  for (const g of hit) record[userResult(g, node.side)]++

  // Where the games that missed went instead, by the first move off the line.
  const elsewhere = new Map()
  for (const g of pool) {
    if (reached(node, g)) continue
    const d = deviation(node, g)
    if (d.ended) continue
    const move = formatMove(d.ply, d.played)
    const key = `${d.by}|${move}`
    const row = elsewhere.get(key) ?? { move, mine: d.by === node.side, count: 0 }
    row.count++
    elsewhere.set(key, row)
  }

  return {
    of: pool.length,
    reached: hit.length,
    record,
    elsewhere: [...elsewhere.values()].sort((a, b) => b.count - a.count).slice(0, 7),
    missed: pool.length - hit.length,
    // Results by how the opponent's rating compared with the player's, and whether the score is moving.
    byRating: byRatingView(node, games, settings),
    trend: trendView(node, games, settings),
  }
}

/**
 * The record over `games` as { stats, periods }. `periods` is only for a completed mission:
 * the same figures on each side of the game that completed it.
 */
function recordView(node, games, settings, mission) {
  const done = mission?.status === 'done' && mission.completedAt
  return {
    stats: recordStats(node, games, settings),
    periods: done
      ? {
          completedAt: mission.completedAt,
          before: recordStats(node, games.filter((g) => g.end <= mission.completedAt), settings),
          after: recordStats(node, games.filter((g) => g.end > mission.completedAt), settings),
        }
      : null,
  }
}

/**
 * An opening's study page. For an admin it also opens for a hidden opening,
 * without uncovering it, and lists the hidden openings beyond it.
 */
export function openingView(tree, progress, games, id, admin = false) {
  const node = tree.byId.get(id)
  if (!node || node === tree.root || (!isUncovered(progress, id) && !admin)) return null
  const hidden = !isUncovered(progress, id)
  const peek = (n) => (isUncovered(progress, n.id) ? nodeView(n, progress) : { ...nodeView(n, progress), status: progress.missions[n.id] ? 'locked' : 'hidden' })
  const { settings } = progress
  // The types of game the player counts and has played with this color, in the order the settings list them.
  const played = new Set(sideGames(node, games, settings).map((g) => g.timeClass))
  const timeClasses = TIME_CLASSES.filter((tc) => played.has(tc))

  const yours = node.plies.map((san, i) => ({ san, ply: i + 1 })).filter((p) => (p.ply % 2 === 1) === (node.side === 'w'))
  const theirs = node.plies.map((san, i) => ({ san, ply: i + 1 })).filter((p) => (p.ply % 2 === 1) !== (node.side === 'w'))
  const mission = progress.missions[id]
  const byUuid = new Map(games.map((g) => [g.uuid, g]))
  const fenParam = encodeURIComponent(node.fen)
  const history = adviceHistory(tree, progress, games, node)

  return {
    ...peek(node),
    blurb: node.blurb ?? '',
    // The story of the opening and its name, one entry per paragraph.
    history: (node.history ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
    ideas: ideaStats(node, history),
    advice: {
      average: average(history.slice(-ADVICE_WINDOW)),
      games: Math.min(history.length, ADVICE_WINDOW),
      of: ADVICE_WINDOW,
      threshold: adviceThreshold(settings),
      mission: adviceMissionView(node, progress, history),
      recent: history.slice(-ADVICE_WINDOW).reverse().map((h) => gameView(h.game, tree, progress, id)),
    },
    yourMoves: yours.map((p) => formatMove(p.ply, p.san)),
    theirMoves: theirs.map((p) => formatMove(p.ply, p.san)),
    ...recordView(node, games, settings, mission),
    // The same again for each type of game, when the player's games here are of more than one.
    timeClasses: timeClasses.length > 1 ? timeClasses.map((tc) => ({ id: tc, ...recordView(node, games.filter((g) => g.timeClass === tc), settings, mission) })) : [],
    missionGames: (hidden ? [] : mission.games).map((u) => byUuid.get(u)).filter(Boolean).reverse().map((g) => gameView(g, tree, progress)),
    children: node.children.filter((c) => admin || isUncovered(progress, c.id)).map(peek),
    hiddenChildren: admin ? 0 : node.children.filter((c) => !isUncovered(progress, c.id)).length,
    links: {
      chesscom: `https://www.chess.com/analysis?fen=${fenParam}`,
      lichess: `https://lichess.org/analysis/standard/${node.fen.replace(/ /g, '_')}#explorer`,
    },
  }
}
