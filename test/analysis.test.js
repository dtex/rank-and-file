import test from 'node:test'
import assert from 'node:assert/strict'
import { ANALYSIS_VERSION, analyseGame, createAnalysis } from '../services/analysis.js'
import { createEngine } from '../services/stockfish.js'
import { createStore } from '../services/store.js'
import { client, signIn, testApp } from './helpers/app.js'
import { testStore } from './helpers/db.js'

const MOVES = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'.split(' ')
const game = (uuid, end, moves = MOVES, extra = {}) => ({
  uuid, url: `https://www.chess.com/game/live/${uuid}`, end, rated: true, timeClass: 'blitz', rules: 'chess',
  white: { name: 'me', rating: 800, result: 'win' }, black: { name: 'them', rating: 800, result: 'resigned' }, moves, ...extra,
})
/** An engine that calls every position 25 centipawns better for the side to move. */
const fakeEngine = () => ({ asked: [], stopped: 0, async evaluate(fen) { this.asked.push(fen); return { cp: 25, mate: null, best: 'a2a3' } }, stop() { this.stopped++ } })
const waiting = (pool, userId, over = {}) =>
  createStore(pool).nextToAnalyse({ version: ANALYSIS_VERSION, perUser: 300, minPlies: 10, userId, ...over }).then((rows) => rows.map((r) => r.game.uuid))

test('a game is evaluated position by position, from White’s side, and not past its end', async () => {
  const engine = fakeEngine()
  const evals = await analyseGame(game('a', 1), engine)
  assert.equal(evals.length, 11)
  assert.deepEqual([evals[0], evals[1]], [[25, null, 'a2a3', 'a2a3'], [-25, null, 'a2a3', 'a2a3']])
  const mated = await analyseGame(game('m', 1, ['f3', 'e5', 'g4', 'Qh4#']), fakeEngine())
  assert.deepEqual([mated.length, mated.at(-1)], [5, null])
})

test('the games waiting for the engine are each user’s newest, read once', async () => {
  const { pool, userId, store } = await testStore()
  await store.saveGames([
    game('old', 100), game('new', 300), game('mid', 200), game('short', 400, ['e4', 'e5']),
    game('variant', 500, MOVES, { rules: 'chess960' }), game('set', 600, MOVES, { customStart: true }),
  ])
  assert.deepEqual(await waiting(pool, userId), ['new', 'mid', 'old'])
  assert.deepEqual(await waiting(pool, userId, { perUser: 2 }), ['new', 'mid'], 'older games are never read')

  await store.saveAnalysis('new', { version: ANALYSIS_VERSION, plies: MOVES.length, evals: [] })
  assert.deepEqual(await waiting(pool, userId), ['mid', 'old'])
  assert.deepEqual(await waiting(pool, userId, { version: ANALYSIS_VERSION + 1 }), ['new', 'mid', 'old'], 'a newer engine reads it again')
  await store.saveAnalysis('new', { version: ANALYSIS_VERSION, plies: 6, evals: [] })
  assert.deepEqual(await waiting(pool, userId), ['new', 'mid', 'old'], 'and so does a game that has grown')

  await store.saveAnalysis('gone', { version: ANALYSIS_VERSION, plies: 10, evals: [] })
  assert.deepEqual([...(await store.loadAnalyses()).keys()], ['new'], 'nothing is kept for a game that is not stored')
  await store.reset()
  assert.equal((await pool.query('select 1 from game_analysis where user_id = $1', [userId])).rowCount, 0, 'deleting the games deletes the readings')
})

test('the worker reads what is waiting, then stops; a failure ends the run and the next wake tries again', async () => {
  const saved = []
  let queue = [{ userId: 'u1', game: game('a', 2) }, { userId: 'u2', game: game('b', 1) }]
  const store = {
    nextToAnalyse: async () => queue.filter(({ game: g }) => !saved.some((s) => s.uuid === g.uuid)),
    forUser: (userId) => ({ saveAnalysis: async (uuid, row) => { saved.push({ userId, uuid, ...row }) } }),
  }
  const engine = fakeEngine()
  const errors = []
  const worker = createAnalysis({ store, engine, log: { error: (e) => errors.push(e) } })
  worker.wake()
  worker.wake()
  await worker.idle()
  assert.deepEqual(saved.map((s) => [s.userId, s.uuid, s.version, s.plies, s.evals.length]), [['u1', 'a', ANALYSIS_VERSION, 10, 11], ['u2', 'b', ANALYSIS_VERSION, 10, 11]])
  assert.equal(engine.asked.length, 22)

  queue = [{ userId: 'u1', game: game('c', 3) }]
  let broken = true
  engine.evaluate = async () => { if (broken) throw new Error('engine fell over'); return { cp: 0, mate: null, best: 'a2a3' } }
  worker.wake()
  await worker.idle()
  assert.deepEqual([errors.length, saved.length, engine.stopped], [1, 2, 1])
  broken = false
  worker.wake()
  await worker.idle()
  assert.equal(saved.at(-1).uuid, 'c')
  await worker.stop()
})

test('the real engine starts, finds a mate in one, calls the first position level, and stops', async () => {
  const engine = createEngine()
  try {
    const mate = await engine.evaluate('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', 8)
    assert.deepEqual(mate, { cp: 9999, mate: 1, best: 'd8h4', line: ['d8h4'] })
    const start = await engine.evaluate('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 8)
    assert.ok(Math.abs(start.cp) < 150 && start.mate === null && /^[a-h][1-8][a-h][1-8]$/.test(start.best))
    assert.ok(start.line.length > 1 && start.line.length <= 5 && start.line[0] === start.best, 'with the first moves of the line it expects')
    assert.equal(engine.running, true)
  } finally {
    engine.stop()
  }
  assert.equal(engine.running, false)
})

test('Slips and Tips is for admins until it is opened to everyone, and the slips themselves are for members', async () => {
  const lost = game('lost', 100, 'e4 e5 Qh5 Nc6 Qxe5+ Nxe5 d4 Nc6 d5 Nb8'.split(' '), { white: { name: 'me', rating: 800, result: 'resigned' }, black: { name: 'them', rating: 800, result: 'win' } })
  const evals = Array.from({ length: 11 }, (_, i) => (i === 5 ? [-900, null, 'c6e5'] : i > 5 ? [-900, null, 'a2a3'] : [0, null, 'a2a3']))
  const seed = async (ctx, me) => {
    const store = createStore(ctx.pool).forUser(me.userId)
    await store.saveGames([lost])
    await store.saveAnalysis('lost', { version: ANALYSIS_VERSION, plies: 10, evals })
  }

  const closed = await testApp()
  const outsider = await signIn(closed)
  await seed(closed, outsider)
  assert.equal((await outsider.get('/api/state')).json().slips, false)
  assert.equal((await outsider.get('/api/slips')).statusCode, 404)
  assert.equal('slips' in (await outsider.get('/api/games')).json().games[0], false)
  const boss = `boss-${Date.now()}@example.com`
  const admin = await signIn(await testApp({ env: { ADMIN_ACCOUNTS: boss } }), boss)
  assert.equal((await admin.get('/api/state')).json().slips, true, 'an admin has the screen before anyone else')

  const open = await testApp({ env: { SLIPS_SCREEN: 'everyone' } })
  const free = await signIn(open)
  await seed(open, free)
  assert.equal((await free.get('/api/state')).json().slips, true)
  const view = (await free.get('/api/slips?result=all&size=50')).json()
  assert.deepEqual([view.member, view.games, view.slips, view.filters.size, view.kinds[0].id, 'slips' in view.kinds[0]], [false, 1, 1, 50, 'moved_into', false])
  assert.deepEqual((await free.get('/api/games')).json().games[0].slips, { count: 1 })
  assert.equal((await free.get('/api/account/export')).statusCode < 500, true)
  assert.equal((await client(open.app).get('/api/slips')).statusCode, 401)

  await open.pool.query(`insert into gifts (email, days) values ($1, 30)`, [free.email])
  const member = (await free.get('/api/slips')).json()
  assert.deepEqual([member.member, member.kinds[0].slips[0].move], [true, '3.Qxe5+'])
  assert.equal((await free.get('/api/games')).json().games[0].slips.list[0].move, '3.Qxe5+')
})
