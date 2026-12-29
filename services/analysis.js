// Reads players' games with the chess engine, in the background, one game at a time.
// There is no list of jobs: a game is waiting when it is among its player's newest
// ANALYSE_GAMES and game_analysis has no up-to-date row for it (nextToAnalyse in store.js).
import { Chess } from 'chess.js'
import { ANALYSE_GAMES, MIN_PLIES, replay } from './mistakes.js'

/** Raise when the engine or the depth changes, and every game is read again. */
export const ANALYSIS_VERSION = 1
/** Deep enough to find 95% of the mistakes depth 14 finds, at a quarter of the time (design/03). */
export const DEPTH = 12
/** The engine process is stopped after this long with nothing to read. */
const IDLE_MS = 60_000

/**
 * The engine's evaluation of every position of a game, from White's side, in the shape
 * services/mistakes.js reads: [cp, mate, best, line], or null where there is no move to make.
 */
export async function analyseGame(game, engine, depth = DEPTH) {
  const { fens } = replay(game)
  const evals = []
  for (const [i, fen] of fens.entries()) {
    if (i === fens.length - 1 && new Chess(fen).isGameOver()) {
      evals.push(null)
      break
    }
    const { cp, mate, best, line = [best] } = await engine.evaluate(fen, depth)
    const sign = i % 2 === 0 ? 1 : -1
    evals.push([cp * sign, mate === null ? null : mate * sign, best, line.join(' ')])
  }
  return evals
}

/**
 * The worker. `wake()` starts it reading if it is not already; it stops by itself when nothing
 * is waiting. A failure is logged and ends the run, and the next wake tries again.
 */
export function createAnalysis({ store, engine, log = console, idleMs = IDLE_MS }) {
  let running = null
  let idleTimer = null
  let stopped = false

  async function run() {
    clearTimeout(idleTimer)
    try {
      while (!stopped) {
        const batch = await store.nextToAnalyse({ version: ANALYSIS_VERSION, perUser: ANALYSE_GAMES, minPlies: MIN_PLIES })
        if (!batch.length) break
        for (const { userId, game } of batch) {
          if (stopped) break
          const evals = await analyseGame(game, engine)
          await store.forUser(userId).saveAnalysis(game.uuid, { version: ANALYSIS_VERSION, plies: game.moves.length, evals })
        }
      }
    } catch (err) {
      log.error(err, 'analysis stopped')
      engine.stop()
    } finally {
      running = null
      if (!stopped) {
        idleTimer = setTimeout(() => engine.stop(), idleMs)
        idleTimer.unref?.()
      }
    }
  }

  return {
    wake() {
      if (stopped) return
      running ??= run()
    },
    /** Resolves when the worker has nothing left to read. For tests and shutdown. */
    async idle() {
      while (running) await running
    },
    async stop() {
      stopped = true
      clearTimeout(idleTimer)
      await running
      engine.stop()
    },
  }
}
