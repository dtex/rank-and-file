// The chess engine: Stockfish, run as a separate process and spoken to in UCI over its
// standard input and output. (services/engine.js is the app's own engine, which runs syncs.)
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

/** How much of the engine's expected line is kept with each evaluation. */
const LINE_MOVES = 5

/** A position that takes longer than this has hung the engine. */
const TIMEOUT_MS = 30_000

/** The command that starts the engine: the one at `path` when given, or the small WebAssembly build from npm. */
function command(path) {
  if (!path) return [process.execPath, [require('stockfish').findEngine('lite-single')]]
  return /\.[cm]?js$/.test(path) ? [process.execPath, [path]] : [path, []]
}

/**
 * An engine that starts when first asked and can be stopped while idle.
 *   evaluate(fen, depth)  -> { cp, mate, best, line } for the side to move: cp in centipawns, with a forced
 *                            mate as 10000 less the moves to it; mate the moves to it, or null; line the
 *                            first few moves it expects, starting with best
 *   stop()                ends the process; the next evaluate starts another
 */
export function createEngine({ path = '' } = {}) {
  let proc = null
  let onLine = null
  let fail = null
  let turn = Promise.resolve()

  function start() {
    const [cmd, args] = command(path)
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'] })
    proc = child
    let buffer = ''
    child.stdout.on('data', (chunk) => {
      buffer += chunk
      let end
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end).trim()
        buffer = buffer.slice(end + 1)
        onLine?.(line)
      }
    })
    const gone = (err) => {
      if (proc === child) proc = null
      fail?.(err instanceof Error ? err : new Error('The chess engine stopped.'))
    }
    child.on('error', gone)
    child.on('exit', gone)
    child.stdin.on('error', () => {})
    return until((line) => line === 'uciok', 'uci')
      .then(() => { send('setoption name Threads value 1'); send('setoption name Hash value 16') })
      .then(() => until((line) => line === 'readyok', 'isready'))
  }

  const send = (text) => proc?.stdin.write(`${text}\n`)

  /** Send commands, then wait for the line `done` accepts. Rejects if the engine dies or says nothing in time. */
  function until(done, ...commands) {
    return new Promise((resolve, reject) => {
      const finish = (settle, value) => {
        clearTimeout(timer)
        onLine = fail = null
        settle(value)
      }
      const timer = setTimeout(() => {
        stop()
        finish(reject, new Error('The chess engine did not answer.'))
      }, TIMEOUT_MS)
      fail = (err) => finish(reject, err)
      onLine = (line) => {
        try {
          const value = done(line)
          if (value) finish(resolve, value)
        } catch (err) {
          finish(reject, err)
        }
      }
      commands.forEach(send)
    })
  }

  async function evaluate(fen, depth) {
    if (!proc) await start()
    let last = null
    return until((line) => {
      if (line.startsWith('info ')) {
        const score = line.match(/ score (cp|mate) (-?\d+)/)
        const pv = line.match(/ pv (.+)$/)
        if (score && pv) last = { kind: score[1], value: Number(score[2]), line: pv[1].trim().split(/\s+/).slice(0, LINE_MOVES) }
        return null
      }
      if (!line.startsWith('bestmove')) return null
      if (!last) throw new Error(`The chess engine gave no score for ${fen}`)
      const mate = last.kind === 'mate' ? last.value : null
      // "mate 0" is the side to move already mated; callers do not ask about finished games.
      const cp = mate === null ? last.value : mate > 0 ? 10000 - mate : -10000 - mate
      return { cp, mate, best: last.line[0], line: last.line }
    }, `position fen ${fen}`, `go depth ${depth}`)
  }

  function stop() {
    const child = proc
    proc = null
    if (!child) return
    child.stdin.write('quit\n')
    child.kill()
  }

  return {
    // One position at a time: UCI has no way to tell two answers apart.
    evaluate: (fen, depth) => {
      const run = turn.then(() => evaluate(fen, depth))
      turn = run.catch(() => {})
      return run
    },
    stop,
    get running() { return !!proc },
  }
}
