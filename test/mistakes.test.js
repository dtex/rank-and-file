import test from 'node:test'
import assert from 'node:assert/strict'
import { KINDS, exchange, findMistakes, gameSlips, mistakesView, winChance } from '../services/mistakes.js'

const SETTINGS = { usernames: { chesscom: 'me', lichess: '' }, timeClasses: ['blitz'], ratedOnly: true }
let n = 0
/** A game record as the sites' clients trim it. `side` is the color "me" played. */
function game(moves, { side = 'w', result = 'checkmated', end = 1000 + n } = {}) {
  const me = { name: 'me', rating: 800, result }
  const them = { name: 'them', rating: 800, result: result === 'win' ? 'resigned' : 'win' }
  return { uuid: `g${++n}`, url: `https://www.chess.com/game/live/${n}`, end, rated: true, timeClass: 'blitz', rules: 'chess', white: side === 'w' ? me : them, black: side === 'w' ? them : me, moves: moves.split(' ') }
}
/** Level evaluations for every position of a game, with the ones given by index written over them. */
function evals(g, over = {}) {
  return Array.from({ length: g.moves.length + 1 }, (_, i) => over[i] ?? [0, null, 'a2a3'])
}
const kinds = (g, e, side) => findMistakes(g, e, side).map((m) => m.kind)

test('win chance is even at level, about three in four a piece up, and symmetrical', () => {
  assert.equal(winChance(0), 50)
  assert.ok(Math.abs(winChance(300) - 75.1) < 0.1)
  assert.ok(Math.abs(winChance(300) + winChance(-300) - 100) < 1e-9)
  assert.ok(winChance(9999) > 99.9 && winChance(-9999) < 0.1)
})

test('a move is a mistake from a 20-point drop, and the engine’s own choice never is', () => {
  const g = game('e4 e5 Nf3 Nc6')
  assert.deepEqual(findMistakes(g, evals(g, { 3: [-220, null, 'b8c6'] }), 'w'), [], '19 points')
  const [m] = findMistakes(g, evals(g, { 3: [-240, null, 'b8c6'] }), 'w')
  assert.deepEqual([m.ply, m.move, m.best, m.blunder, m.drop], [3, '2.Nf3', '2.a3', false, 21])
  assert.deepEqual(findMistakes(g, evals(g, { 2: [0, null, 'g1f3'], 3: [-900, null, 'b8c6'] }), 'w'), [], 'the engine chose it too')
  assert.equal(findMistakes(g, evals(g, { 3: [-600, null, 'b8c6'] }), 'w')[0].blunder, true)
})

test('only the player’s own moves are judged', () => {
  const g = game('e4 e5 Nf3 Nc6')
  const e = evals(g, { 2: [300, null, 'g1f3'], 3: [300, null, 'g8f6'], 4: [900, null, 'a2a3'] })
  assert.deepEqual(findMistakes(g, e, 'w'), [])
  assert.deepEqual(findMistakes(g, e, 'b').map((m) => m.move), ['1...e5', '2...Nc6'])
})

test('each kind of mistake is told apart', () => {
  // The queen takes a guarded pawn.
  let g = game('e4 e5 Qh5 Nc6 Qxe5+ Nxe5')
  assert.deepEqual(kinds(g, evals(g, { 5: [-900, null, 'c6e5'] }), 'w'), ['moved_into'])
  // A bishop is attacked by a pawn and stays.
  g = game('e4 e5 Nf3 Nc6 Bb5 a6 a3 axb5')
  assert.deepEqual(kinds(g, evals(g, { 6: [30, null, 'b5a4'], 7: [-300, null, 'a6b5'] }), 'w'), ['ignored_threat'])
  // The pawn guarding a bishop steps away.
  g = game('e4 e5 Bc4 d6 d3 Be6 Nf3 f6 Bxe6', { side: 'b' })
  assert.deepEqual(kinds(g, evals(g, { 7: [20, null, 'b8c6'], 8: [350, null, 'c4e6'] }), 'b'), ['left_unguarded'])
  // A bishop is there for the taking and is left.
  g = game('e4 e5 Nf3 Nc6 Bb5 a6 a3 h6 Ba4', { side: 'b' })
  assert.deepEqual(kinds(g, evals(g, { 7: [-300, null, 'a6b5'], 8: [30, null, 'b5a4'] }), 'b'), ['missed_capture'])
  // A pawn goes for nothing.
  g = game('e4 e5 Nf3 d5 Nxe5', { side: 'b' })
  assert.deepEqual(kinds(g, evals(g, { 3: [30, null, 'b8c6'], 4: [300, null, 'f3e5'] }), 'b'), ['pawn'])
  // Fool's mate, allowed and then missed.
  g = game('f3 e5 g4 Qh4#')
  const mate = { 2: [-50, null, 'e2e4'], 3: [-9999, -1, 'd8h4'], 4: null }
  assert.deepEqual(kinds(g, evals(g, mate), 'w'), ['allowed_mate'])
  g = game('f3 e5 g4 Nc6 e4', { side: 'b' })
  assert.deepEqual(kinds(g, evals(g, { 3: [-9999, -1, 'd8h4'], 4: [-80, null, 'e2e4'] }), 'b'), ['missed_mate'])
  // A knight fork two moves on: it starts by taking a pawn, and the engine's line ends a rook up.
  const fork = 'g5f7 d8e7 f7h8 d7d6'
  g = game('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6 Nxf7 Qe7 Nxh8 d6', { side: 'b' })
  assert.deepEqual(kinds(g, evals(g, { 7: [60, null, 'd7d5'], 8: [500, null, 'g5f7', fork] }), 'b'), ['tactic'])
  // The same fork, there to be played and passed over.
  g = game('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6 Nf3')
  assert.deepEqual(kinds(g, evals(g, { 8: [500, null, 'g5f7', fork], 9: [30, null, 'd7d6'] }), 'w'), ['missed_tactic'])
  // Nothing is taken at once.
  g = game('e4 e5 Nf3 Nc6')
  assert.deepEqual(kinds(g, evals(g, { 3: [-300, null, 'b8c6'] }), 'w'), ['other'])
  for (const k of Object.values(KINDS)) assert.ok(k.label && k.tip.length > 40, 'every kind has a name and a tip')
})

test('a trade is not a piece lost, and taking with the wrong piece is not a capture missed', () => {
  // Bishop takes knight, pawn takes bishop: level, whatever the engine thinks of it.
  let g = game('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6')
  assert.deepEqual(kinds(g, evals(g, { 6: [60, null, 'b5a4'], 7: [-200, null, 'd7c6'] }), 'w'), ['other'])
  // Both recaptures take the bishop; the engine preferred the other one.
  g = game('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 bxc6 d4', { side: 'b' })
  assert.deepEqual(kinds(g, evals(g, { 7: [-20, null, 'd7c6'], 8: [240, null, 'd2d4'] }), 'b'), ['other'])
  assert.equal(exchange('r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4', { from: 'b5', to: 'c6' }), 0)
})

test('mistakes are kept by when the engine read the game, and worked out again when it reads it again', () => {
  const g = game('e4 e5 Nf3 Nc6')
  const bad = evals(g, { 3: [-300, null, 'b8c6'] })
  assert.equal(findMistakes(g, bad, 'w', 1).length, 1)
  assert.equal(findMistakes(g, evals(g), 'w', 1).length, 1, 'the same reading is not judged twice')
  assert.equal(findMistakes(g, evals(g), 'w', 2).length, 0)
})

test('a game the engine read part of gives the mistakes of that part, and a cut game is not over', () => {
  const g = game('e4 e5 Qh5 Nc6 Qxe5+ Nxe5')
  assert.deepEqual(findMistakes({ ...g, uuid: 'part' }, evals(g, { 5: [-900, null, 'c6e5'] }).slice(0, 4), 'w'), [])
  // The last stored move is judged like any other, and nothing says the opponent failed to punish it.
  const cut = game('e4 e5 Qh5 Nc6 Qxe5+')
  const [m] = findMistakes(cut, evals(cut, { 5: [-900, null, 'c6e5'] }), 'w')
  assert.deepEqual([m.kind, m.punished], ['moved_into', null])
})

test('the screen shows the costliest kinds of slip, and only a member is sent the slips themselves', () => {
  const lost = game('e4 e5 Qh5 Nc6 Qxe5+ Nxe5 d4 Nc6 d5 Nb8', { result: 'timeout', end: 5000 })
  const won = game('e4 e5 Nf3 Nc6 Bb5 a6 a3 axb5 d4 exd4', { result: 'win', end: 5001 })
  const unread = game('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', { end: 5002 })
  const short = game('e4 e5', { end: 5003 })
  const analyses = new Map([
    [lost.uuid, { evals: evals(lost, { 4: [400, null, 'g1f3'], 5: [-900, null, 'c6e5'], 6: [-900, null, 'd2d4'], 7: [-900, null, 'a7a6'], 8: [-900, null, 'd4d5'], 9: [-900, null, 'a7a6'], 10: [-900, null, 'a2a3'] }) }],
    [won.uuid, { evals: evals(won, { 6: [30, null, 'b5a4'], 7: [-300, null, 'a6b5'], 8: [-300, null, 'd2d4'], 9: [-300, null, 'e5d4'], 10: [-300, null, 'a2a3'] }) }],
  ])
  const games = [lost, won, unread, short]

  const free = mistakesView(games, analyses, SETTINGS, {}, false)
  assert.deepEqual([free.games, free.losses, free.waiting, free.slips], [2, 1, 1, 1], 'a game too short to read is not waited for')
  assert.deepEqual(free.kinds.map((k) => [k.id, k.count, k.games, 'slips' in k]), [['moved_into', 1, 1, false]])
  assert.ok(free.kinds[0].tip)
  assert.deepEqual([free.wereWinning, free.firstBlunder, free.endings], [1, 3, [{ label: 'On time', count: 1 }]])
  assert.deepEqual(free.phases[0], { label: '1 to 10', moves: 5, slips: 1, per100: 20 })
  assert.doesNotMatch(JSON.stringify(free), /Qxe5/, 'no single move reaches a free player')

  const member = mistakesView(games, analyses, SETTINGS, { result: 'all' }, true)
  assert.deepEqual(member.kinds.map((k) => k.id).sort(), ['ignored_threat', 'moved_into'])
  const [slip] = member.kinds.find((k) => k.id === 'moved_into').slips
  assert.deepEqual([slip.move, slip.best, slip.reply, slip.opponent, slip.whenWinning, slip.url], ['3.Qxe5+', '3.Nf3', '3...Nxe5', 'them', true, lost.url])

  assert.equal(mistakesView(games, analyses, SETTINGS, { side: 'b' }, true).games, 0)

  // Two small slips of one kind cost less than one blunder of another, and only the two costliest kinds are shown.
  const flat = (g) => Object.fromEntries(Array.from({ length: g.moves.length - 4 }, (_, i) => [i + 5, [300, null, 'a2a3']]))
  for (const end of [5004, 5005]) {
    const pawn = game('e4 e5 Nf3 d5 Nxe5 dxe4 d4 Nc6 Nxc6 bxc6', { side: 'b', end })
    games.push(pawn)
    analyses.set(pawn.uuid, { evals: evals(pawn, { 3: [30, null, 'b8c6'], 4: [300, null, 'f3e5'], ...flat(pawn) }) })
  }
  const top = mistakesView(games, analyses, SETTINGS, { result: 'all' }, false)
  assert.deepEqual(top.kinds.map((k) => [k.id, k.count]), [['moved_into', 1], ['pawn', 2]])
  assert.equal(top.slips, 4, 'the total still counts the kinds that are not shown')
  assert.ok(top.kinds[0].share > top.kinds[1].share && top.kinds[0].share + top.kinds[1].share < 100)
  assert.equal(mistakesView(games, analyses, { ...SETTINGS, timeClasses: ['rapid'] }, {}, true).games, 0, 'games the settings leave out are left out here')

  assert.deepEqual(gameSlips(lost, analyses.get(lost.uuid), SETTINGS, false), { count: 1 })
  assert.equal(gameSlips(lost, analyses.get(lost.uuid), SETTINGS, true).list[0].move, '3.Qxe5+')
  assert.equal(gameSlips(unread, undefined, SETTINGS, true), null)
})
