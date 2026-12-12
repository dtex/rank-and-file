// Lichess sign-in. Lichess has no app registration and no secret: the client id is any
// name for this site, and PKCE does the rest. Lichess confirms an address before keeping it.
const get = async (fetchImpl, path, accessToken) => {
  const res = await fetchImpl(`https://lichess.org/api/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } })
  if (!res.ok) throw new Error(`lichess.org returned ${res.status} for ${path}`)
  return res.json()
}

export default {
  id: 'lichess',
  name: 'lichess.org',
  authorizeUrl: 'https://lichess.org/oauth',
  tokenUrl: 'https://lichess.org/api/token',
  scope: 'email:read',
  needs: ['CLIENT_ID'],
  async profile(accessToken, fetchImpl) {
    const { id, username } = await get(fetchImpl, 'account', accessToken)
    const { email } = await get(fetchImpl, 'account/email', accessToken)
    return { subject: String(id), email: email ?? null, emailVerified: !!email, username: username ?? null }
  },
}
