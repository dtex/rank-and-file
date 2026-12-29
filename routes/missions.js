import { loadState, locked } from '../services/engine.js'
import { switchMission } from '../services/missions.js'
import { TIME_CLASSES } from '../services/store.js'
import { gamesView, openingView, stateView } from '../services/views.js'
import { gameSlips, mistakesView } from '../services/mistakes.js'

export default async function missionRoutes(app) {
  /** The state every screen starts from, with whether this user has the Slips and Tips screen. */
  const state = (req, tree, progress, games) => ({ ...stateView(tree, progress, games, req.cb.plan, req.cb.admin), slips: req.cb.slips })

  app.get('/api/state', (req) => locked(req.cb.store, async () => {
    const { tree, progress, games } = await loadState(req.cb)
    return state(req, tree, progress, games)
  }))

  app.get('/api/games', (req) => locked(req.cb.store, async () => {
    const { tree, progress, games } = await loadState(req.cb)
    const view = gamesView(tree, progress, games)
    if (!req.cb.slips) return view
    // Each game's slips, where the engine has read it: the count for everyone, the list for members.
    const analyses = await req.cb.store.loadAnalyses()
    const byUuid = new Map(games.map((g) => [g.uuid, g]))
    for (const g of view.games) g.slips = gameSlips(byUuid.get(g.uuid), analyses.get(g.uuid), progress.settings, req.cb.plan.subscribed)
    return { ...view, member: req.cb.plan.subscribed }
  }))

  // Query: size (50, 100 or 300 games), result ('all', or losses only), timeClass, side.
  app.get('/api/slips', (req, reply) => locked(req.cb.store, async () => {
    if (!req.cb.slips) return reply.code(404).send({ error: 'Slips and Tips is not open yet.' })
    const { progress, games } = await loadState(req.cb)
    const analyses = await req.cb.store.loadAnalyses()
    const { size, result, timeClass, side } = req.query
    return mistakesView(games, analyses, progress.settings, {
      size, result,
      timeClass: TIME_CLASSES.includes(timeClass) ? timeClass : null,
      side: side === 'w' || side === 'b' ? side : null,
    }, req.cb.plan.subscribed)
  }))

  app.get('/api/openings/:id', (req, reply) => locked(req.cb.store, async () => {
    const { tree, progress, games } = await loadState(req.cb)
    const view = openingView(tree, progress, games, req.params.id, req.cb.admin)
    if (!view && progress.missions[req.params.id]?.status === 'locked') {
      return reply.code(402).send({ error: 'That opening is locked. Subscribe to open it again, with its progress intact.', paywall: true })
    }
    return view ?? reply.code(404).send({ error: 'You have not uncovered that opening yet.' })
  }))

  // Body: { id } of a parked mission to resume. There is no way to choose a hidden opening.
  app.post('/api/missions/switch', (req, reply) => locked(req.cb.store, async () => {
    const { tree, progress, games } = await loadState(req.cb)
    const id = req.body?.id
    if (typeof id !== 'string') return reply.code(400).send({ error: 'Say which parked mission to resume.' })
    try {
      switchMission(tree, progress, id, Math.floor(Date.now() / 1000))
    } catch (err) {
      if (err.paywall) return reply.code(402).send({ error: err.message, paywall: true })
      return reply.code(409).send({ error: err.message })
    }
    await req.cb.store.saveProgress(progress)
    return state(req, tree, progress, games)
  }))

  app.post('/api/events/seen', (req) => locked(req.cb.store, async () => {
    const { tree, progress, games } = await loadState(req.cb)
    const ids = new Set(req.body?.ids || [])
    for (const e of progress.events) if (ids.has(e.id)) e.seen = true
    await req.cb.store.saveProgress(progress)
    return state(req, tree, progress, games)
  }))
}
