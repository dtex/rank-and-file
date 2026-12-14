import { adviceThreshold } from '../services/advice.js'
import { locked } from '../services/engine.js'
import { saveSettings } from '../services/settings.js'
import { LAYOUTS, LAYOUT_DEVICES, TIME_CLASSES, openingsLayout } from '../services/store.js'
import { planView } from '../services/views.js'

export default async function settingsRoutes(app) {
  app.get('/api/settings', async (req) => {
    const p = await req.cb.store.loadProgress()
    return { settings: { ...p.settings, adviceThreshold: adviceThreshold(p.settings) }, timeClassOptions: TIME_CLASSES, lastSync: p.lastSync, plan: planView(req.cb.plan, p) }
  })

  app.put('/api/settings', (req) => locked(req.cb.store, async () => ({ settings: await saveSettings(req.cb.store, req.body || {}) })))

  // Body: { device: 'desktop' | 'mobile', layout: 'map' | 'outline' }. Saved per kind of device, so a
  // phone and a laptop can each keep their own.
  app.put('/api/settings/layout', (req, reply) => locked(req.cb.store, async () => {
    const { device, layout } = req.body || {}
    if (!LAYOUT_DEVICES.includes(device) || !LAYOUTS.includes(layout)) {
      return reply.code(400).send({ error: 'Say which kind of device (desktop or mobile) and which layout (map or outline).' })
    }
    const p = await req.cb.store.loadProgress()
    p.settings.openingsLayout = { ...openingsLayout(p.settings), [device]: layout }
    await req.cb.store.saveProgress(p)
    return { openingsLayout: p.settings.openingsLayout }
  }))
}
