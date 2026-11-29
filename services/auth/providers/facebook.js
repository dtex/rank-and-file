// Facebook sign-in. Facebook has no "verified" flag: it leaves the address out
// unless the person has confirmed it, so an address that arrives is taken as verified.
export default {
  id: 'facebook',
  name: 'Facebook',
  authorizeUrl: 'https://www.facebook.com/dialog/oauth',
  tokenUrl: 'https://graph.facebook.com/oauth/access_token',
  scope: 'email',
  async profile(accessToken, fetchImpl) {
    const res = await fetchImpl('https://graph.facebook.com/me?fields=id,email', { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) throw new Error(`Facebook returned ${res.status} for the profile`)
    const p = await res.json()
    return { subject: String(p.id), email: p.email ?? null, emailVerified: !!p.email }
  },
}
