// Pure functions: given a game and an engine's evaluation of each of its positions, find the
// player's mistakes, say what kind each one is, and add them up for the Slips and Tips screen.
//
// Evaluations are one entry per position, index 0 being the starting position: [cp, mate, best, line].
//   cp    the score in centipawns, from White's side; a forced mate is 10000 less the moves to it
//   mate  moves to a forced mate, positive when White mates, or null
//   best  the engine's move, as "e2e4"
//   line  the moves the engine expects from here, best first, as "e2e4 e7e5 g1f3"; may be missing
// The entry is null for a position with no moves to make (the game ended there).
import { Chess } from 'chess.js'
import { gameSite } from './sites.js'
import { formatMove, ineligibleReason, userResult, userSide } from './matcher.js'

/** A move is a mistake when it costs this many points of win chance, and a blunder at BLUNDER_DROP. */
export const MISTAKE_DROP = 20
export const BLUNDER_DROP = 30
/** Ahead by about a piece: what "a winning position" means on the screen. */
export const WINNING = 300
/** Games with fewer plies than this are not read by the engine. */
export const MIN_PLIES = 10
/** Each player's newest this many readable games are read by the engine. Older ones never are. */
export const ANALYSE_GAMES = 300

/** The kinds of mistake, in the order the screen lists them when counts tie. `label` completes "You …". */
export const KINDS = {
  moved_into: {
    label: 'Moved a piece to a square where it is taken',
    tip: 'Before you let go of a piece, look at the square it is going to and count what attacks it and what guards it. If more attack than guard, pick another square.',
  },
  ignored_threat: {
    label: 'Left a piece where it was already attacked',
    tip: 'Start every turn by asking what your opponent’s last move attacks. If one of your pieces can be taken for nothing, deal with that before anything else: move it, guard it or take the attacker.',
  },
  left_unguarded: {
    label: 'Moved away a piece that was guarding another',
    tip: 'Before you move a piece, ask what it is doing where it stands. If it guards another piece or blocks an attack, that job has to be covered before it leaves.',
  },
  missed_capture: {
    label: 'Did not take a piece that was free',
    tip: 'After every move by your opponent, look at each of their pieces in turn and ask whether you can take it and what takes back. A piece nobody guards is yours.',
  },
  pawn: {
    label: 'Lost a pawn, or did not take one',
    tip: 'Pawns decide close games. Count attackers and guards on pawns the way you do on pieces, and take a free pawn when taking it leaves nothing of yours hanging.',
  },
  allowed_mate: {
    label: 'Allowed a forced mate',
    tip: 'Before each move, look at every check your opponent would have after it. If your king has no escape square, make one: a pawn move in front of a castled king is often enough.',
  },
  missed_mate: {
    label: 'Missed a forced mate',
    tip: 'When your queen or rooks are near the enemy king, look at every check you have before any other move, and for each one count the squares the king can run to.',
  },
  tactic: {
    label: 'Walked into a fork, pin or other two-move trick',
    tip: 'Nothing was hanging yet, but it was two moves later. Before you move, look at your opponent’s checks, captures and threats in the new position, and above all for one piece that would attack two of yours.',
  },
  missed_tactic: {
    label: 'Missed a two-move trick that wins material',
    tip: 'Look at your own checks, captures and threats before settling on a quiet move. A check or a threat that also attacks a second piece usually wins one of them.',
  },
  allowed_check: {
    label: 'Allowed a strong check',
    tip: 'A check that also attacks something wins it. Before you move, picture each check your opponent could give next and what else that piece would be hitting.',
  },
  other: {
    label: 'Other: no piece was simply left to be taken',
    tip: 'These are quieter: a trade that loses in the end, or a threat two moves deep. Open a few of them and look for what they have in common before trying to fix them.',
  },
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
/** A trick wins at least this much: the exchange, or a piece for a pawn. */
const TRICK = 2

/** The engine's score as the chance of winning, 0 to 100, by the formula Lichess uses. */
export function winChance(cp) {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

const fromUci = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })

/** The move made on a copy of the position, or null when it is not legal there. */
function tryMove(fen, move) {
  try {
    return new Chess(fen).move(move)
  } catch {
    return null
  }
}

/** What the side to move comes out ahead by taking back on `square` with its cheapest piece, each side free to stop. */
function recapture(chess, square) {
  const takes = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured)
  if (!takes.length) return 0
  const cheapest = takes.reduce((a, b) => (VALUE[b.piece] < VALUE[a.piece] ? b : a))
  chess.move(cheapest)
  const won = VALUE[cheapest.captured] - Math.max(0, recapture(chess, square))
  chess.undo()
  return won
}

/** Material a capture wins once the exchanges on its square are played out. Zero or less for a fair trade or a loss. */
export function exchange(fen, move) {
  try {
    const chess = new Chess(fen)
    const made = chess.move(move)
    if (!made.captured) return 0
    return VALUE[made.captured] - Math.max(0, recapture(chess, made.to))
  } catch {
    return 0
  }
}

const material = (chess, color) => chess.board().flat().reduce((sum, sq) => sum + (sq && sq.type !== 'k' ? (sq.color === color ? VALUE[sq.type] : -VALUE[sq.type]) : 0), 0)

/** How far the engine's line looks ahead when asking whether material changes hands: two moves each. */
const LOOK_AHEAD = 4

/**
 * What `color` gains in material over the first moves of the engine's line from a position, or
 * null when the line is too short to say. The line stops after the other side has answered twice.
 */
function swing(fen, line, color) {
  const moves = (line ?? '').split(' ').filter(Boolean).slice(0, LOOK_AHEAD)
  if (moves.length < LOOK_AHEAD) return null
  try {
    const chess = new Chess(fen)
    const before = material(chess, color)
    for (const uci of moves) chess.move(fromUci(uci))
    return material(chess, color) - before
  } catch {
    return null
  }
}

/** True when the capture was already there to be made, and already won material, before the player moved. */
function alreadyThreatened(fenBefore, capture) {
  const parts = fenBefore.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return exchange(parts.join(' '), { from: capture.from, to: capture.to, promotion: capture.promotion }) > 0
}

/**
 * The position before every ply of a game, and the moves in full. Stops at a move that cannot be read.
 * Returns { fens, moves }: fens[i] is the position before moves[i], with one more at the end.
 */
export function replay(game) {
  const chess = new Chess()
  const fens = [chess.fen()]
  const moves = []
  for (const san of game.moves) {
    try {
      moves.push(chess.move(san))
    } catch {
      break
    }
    fens.push(chess.fen())
  }
  return { fens, moves }
}

function kindOf({ before, after, played, fenBefore, fenAfter, white }) {
  const sign = white ? 1 : -1
  const mateBefore = before[1] === null ? 0 : before[1] * sign
  const mateAfter = after[1] === null ? 0 : after[1] * sign
  if (mateAfter < 0 && !(mateBefore < 0)) return 'allowed_mate'
  if (mateBefore > 0) return 'missed_mate'
  const reply = tryMove(fenAfter, fromUci(after[2]))
  const best = tryMove(fenBefore, fromUci(before[2]))
  // Taking back the piece that has just captured is a loss only by what it wins over what that piece took.
  const paid = reply?.to === played.to ? VALUE[played.captured] ?? 0 : 0
  const replyWins = !!reply?.captured && exchange(fenAfter, reply) > paid
  // Taking the same thing with the wrong piece is not a capture missed.
  const bestWins = !!best?.captured && best.to !== played.to && exchange(fenBefore, best) > 0
  if (replyWins && reply.captured !== 'p') {
    if (reply.to === played.to) return 'moved_into'
    return alreadyThreatened(fenBefore, reply) ? 'ignored_threat' : 'left_unguarded'
  }
  if (bestWins && best.captured !== 'p') return 'missed_capture'
  // No piece is lost or won on the spot. Follow the engine's line two moves each to see whether one is:
  // a fork often starts by taking a pawn.
  const me = white ? 'w' : 'b'
  if (swing(fenAfter, after[3], me) <= -TRICK) return 'tactic'
  if (swing(fenBefore, before[3], me) >= TRICK) return 'missed_tactic'
  if (replyWins || bestWins) return 'pawn'
  if (reply?.san.includes('+')) return 'allowed_check'
  return 'other'
}

/** Mistakes already worked out, by game and side. */
const judged = new Map()
const JUDGED_MAX = 50_000

/**
 * The player's mistakes in one game, in the order they were made. `side` is the player's color.
 * Only positions the engine has scored are judged, so a game it read part of gives the mistakes of that part.
 * `at`, when the engine read the game, lets the answer be kept until it reads the game again.
 */
export function findMistakes(game, evals, side, at = null) {
  if (at === null || !game.uuid) return judgeGame(game, evals, side)
  const key = `${game.uuid}:${side}`
  const kept = judged.get(key)
  if (kept?.at === at) return kept.list
  if (judged.size >= JUDGED_MAX) judged.clear()
  const list = judgeGame(game, evals, side)
  judged.set(key, { at, list })
  return list
}

function judgeGame(game, evals, side) {
  const { fens, moves } = replay(game)
  const white = side === 'w'
  const sign = white ? 1 : -1
  const list = []
  for (let i = white ? 0 : 1; i < moves.length; i += 2) {
    const before = evals[i]
    const after = evals[i + 1]
    if (!before || !after) continue
    const played = moves[i]
    if (played.from + played.to === before[2].slice(0, 4)) continue
    const cpBefore = before[0] * sign
    const cpAfter = after[0] * sign
    const drop = winChance(cpBefore) - winChance(cpAfter)
    if (drop < MISTAKE_DROP) continue
    const best = tryMove(fens[i], fromUci(before[2]))
    const reply = tryMove(fens[i + 1], fromUci(after[2]))
    // Punished when the opponent's next move kept most of what the mistake gave away.
    const next = evals[i + 2]
    const punished = i + 1 < moves.length ? (next ? next[0] * sign <= cpAfter + 100 : true) : null
    list.push({
      ply: i + 1,
      move: formatMove(i + 1, played.san),
      best: best ? formatMove(i + 1, best.san) : null,
      reply: reply ? formatMove(i + 2, reply.san) : null,
      fen: fens[i],
      drop: Math.round(drop),
      blunder: drop >= BLUNDER_DROP,
      kind: kindOf({ before, after, played, fenBefore: fens[i], fenAfter: fens[i + 1], white }),
      // Ahead by a piece or more when it was played: an advantage given back.
      whenWinning: cpBefore >= WINNING,
      punished,
    })
  }
  return list
}

/** The best the player's position got in the scored part of the game, in centipawns. */
function peak(evals, side) {
  const sign = side === 'w' ? 1 : -1
  let best = -Infinity
  for (const e of evals) if (e) best = Math.max(best, e[0] * sign)
  return best
}

const PHASES = [['1 to 10', 1, 10], ['11 to 20', 11, 20], ['21 to 30', 21, 30]]
const ENDINGS = { timeout: 'On time', checkmated: 'By checkmate', resigned: 'By resignation', abandoned: 'By leaving the game' }
export const VIEW_SIZES = [50, 100, 300]

/** A game the engine reads: standard chess from the usual start, long enough to say anything about. */
export const analysable = (game) => game.rules === 'chess' && !game.customStart && game.moves.length >= MIN_PLIES

/**
 * What the Slips and Tips screen shows.
 *   games     every stored game, oldest first
 *   analyses  Map of game uuid -> { evals }
 *   filters   { size, result: 'loss' | 'all', timeClass, side }: which games are in view
 *   member    the lists of single slips are sent only to members
 */
/** How many kinds of slip the screen shows: the ones that cost the player most. */
export const TOP_KINDS = 2

export function mistakesView(games, analyses, settings, filters = {}, member = false) {
  const size = VIEW_SIZES.includes(Number(filters.size)) ? Number(filters.size) : VIEW_SIZES.at(-1)
  // Only games the engine reads: the newest ANALYSE_GAMES it can, whatever the settings count.
  const mine = games.filter(analysable).slice(-ANALYSE_GAMES).filter((g) => userSide(g, settings) && !ineligibleReason(g, settings))
  const timeClasses = [...new Set(mine.map((g) => g.timeClass))]
  const pool = mine
    .filter((g) => !filters.timeClass || g.timeClass === filters.timeClass)
    .filter((g) => !filters.side || userSide(g, settings) === filters.side)
    .slice(-size)
  const waiting = pool.filter((g) => !analyses.has(g.uuid)).length
  const read = pool.filter((g) => analyses.has(g.uuid)).map((g) => {
    const side = userSide(g, settings)
    const { evals, at } = analyses.get(g.uuid)
    return { game: g, side, result: userResult(g, side), evals, mistakes: findMistakes(g, evals, side, at) }
  })
  const losses = read.filter((r) => r.result === 'loss')
  const inView = filters.result === 'all' ? read : losses

  // What a kind costs is the winning chances its slips gave away, added up, so one blunder outweighs two small slips.
  const found = Object.entries(KINDS).map(([id, { label, tip }]) => {
    const slips = inView.flatMap((r) => r.mistakes.filter((m) => m.kind === id).map((m) => ({ ...m, r })))
    const judged = slips.filter((m) => m.punished !== null)
    return {
      id, label, tip,
      count: slips.length,
      cost: slips.reduce((n, m) => n + m.drop, 0),
      games: new Set(slips.map((m) => m.r.game.uuid)).size,
      punished: judged.length ? Math.round((100 * judged.filter((m) => m.punished).length) / judged.length) : null,
      ...(member ? { slips: slips.reverse().map((m) => slipView(m, m.r)) } : {}),
    }
  }).filter((k) => k.count)
  const total = found.reduce((n, k) => n + k.cost, 0)
  // "Other" has no habit to offer, so it is counted in the total but never shown.
  const kinds = found.filter((k) => k.id !== 'other').sort((a, b) => b.cost - a.cost || b.count - a.count).slice(0, TOP_KINDS)
    .map(({ cost, ...k }) => ({ ...k, share: Math.round((100 * cost) / total) }))

  const phases = PHASES.map(([label, from, to]) => {
    let moves = 0
    let slips = 0
    for (const r of inView) {
      const scored = r.evals.length - 1
      for (let ply = r.side === 'w' ? 1 : 2; ply <= scored; ply += 2) if (Math.ceil(ply / 2) >= from && Math.ceil(ply / 2) <= to) moves++
      slips += r.mistakes.filter((m) => Math.ceil(m.ply / 2) >= from && Math.ceil(m.ply / 2) <= to).length
    }
    return { label, moves, slips, per100: moves ? Math.round((1000 * slips) / moves) / 10 : null }
  })

  const endings = {}
  for (const r of losses) {
    const how = ENDINGS[(r.side === 'w' ? r.game.white : r.game.black).result] ?? 'Another way'
    endings[how] = (endings[how] || 0) + 1
  }
  const firstBlunders = losses.map((r) => r.mistakes.find((m) => m.blunder)).filter(Boolean).map((m) => Math.ceil(m.ply / 2)).sort((a, b) => a - b)

  return {
    filters: { size, result: filters.result === 'all' ? 'all' : 'loss', timeClass: filters.timeClass || null, side: filters.side || null },
    sizes: VIEW_SIZES,
    timeClasses,
    member,
    games: read.length,
    losses: losses.length,
    waiting,
    slips: found.reduce((n, k) => n + k.count, 0),
    perGame: { loss: perGame(losses), win: perGame(read.filter((r) => r.result === 'win')) },
    // Losses in which the player stood to win at some point in the moves the engine read.
    wereWinning: losses.filter((r) => peak(r.evals, r.side) >= WINNING).length,
    firstBlunder: firstBlunders.length ? firstBlunders[Math.floor((firstBlunders.length - 1) / 2)] : null,
    endings: Object.entries(endings).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    kinds,
    phases,
  }
}

function perGame(rows) {
  return rows.length ? Math.round((10 * rows.reduce((n, r) => n + r.mistakes.length, 0)) / rows.length) / 10 : null
}

/** One slip as the screen lists it. */
function slipView(m, { game, side, result }) {
  const them = side === 'w' ? game.black : game.white
  return {
    uuid: game.uuid, url: game.url, site: gameSite(game), end: game.end, side, result,
    opponent: them.name, timeClass: game.timeClass,
    move: m.move, best: m.best, reply: m.reply, fen: m.fen, blunder: m.blunder, whenWinning: m.whenWinning, punished: m.punished,
  }
}

/** The slips of one game for the game log: how many, and for members which. */
export function gameSlips(game, analysis, settings, member) {
  const side = userSide(game, settings)
  if (!analysis || !side) return null
  const mistakes = findMistakes(game, analysis.evals, side, analysis.at)
  return {
    count: mistakes.length,
    ...(member ? { list: mistakes.map((m) => ({ move: m.move, best: m.best, kind: KINDS[m.kind].label, fen: m.fen, blunder: m.blunder })) } : {}),
  }
}
