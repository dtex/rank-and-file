// The admin screens' API, for the addresses in ADMIN_ACCOUNTS only. Unlike the rest of /api,
// these read across accounts and show other people's addresses and usernames.
import { addCampaign, changeCampaign, giveGift, marketingCsv, marketingList, marketingView, removeCampaign, revokeGift, usersView } from '../services/admin.js'

export default async function adminRoutes(app) {
  const { accounts, config, mailer, pool } = app.ctx

  app.addHook('preHandler', async (req, reply) => {
    if (!req.cb.admin) return reply.code(403).send({ error: 'That page is for admins.' })
  })

  // Marketing: campaigns, the sign-ups each brought, and the mailing list.
  app.get('/api/admin/marketing', async () => marketingView(pool, config))

  // Body: { name, landing, source, medium, campaign, ad, budget, starts, days }. Only the name and the page are required.
  app.post('/api/admin/campaigns', async (req) => {
    await addCampaign(pool, req.body)
    return marketingView(pool, config)
  })

  // The same body, for a campaign that exists.
  app.put('/api/admin/campaigns/:id', async (req) => {
    await changeCampaign(pool, req.params.id, req.body)
    return marketingView(pool, config)
  })

  app.delete('/api/admin/campaigns/:id', async (req) => {
    await removeCampaign(pool, req.params.id)
    return marketingView(pool, config)
  })

  // What `npm run marketing-list` prints, as a file.
  app.get('/api/admin/marketing-list.csv', async (req, reply) => {
    reply.header('Content-Disposition', 'attachment; filename="rank-and-file-marketing-list.csv"').type('text/csv; charset=utf-8')
    return marketingCsv(await marketingList(pool, accounts, config))
  })

  // Users: accounts, members and gifts.
  app.get('/api/admin/users', async () => usersView(pool))

  // Body: { email, days, note, notify }. What `npm run gift` does.
  app.post('/api/admin/gifts', async (req) => {
    const gift = await giveGift({ pool, mailer, config }, req.body)
    if (gift.problem) req.log.error(`Could not send a gift email: ${gift.problem}`)
    return { gift, ...(await usersView(pool)) }
  })

  // Body: { email }. Revokes every gift for that address, used or not.
  app.post('/api/admin/gifts/revoke', async (req) => {
    const revoked = await revokeGift(pool, req.body?.email)
    return { revoked, ...(await usersView(pool)) }
  })
}
