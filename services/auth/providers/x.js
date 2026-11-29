// X sign-in. The app must be a confidential client (type "Web App") with "Request email from
// users" switched on. `users.email` is the scope for the address; X insists on the other two
// to read the profile at all. `confirmed_email` is only ever an address the person confirmed.
export default {
  id: 'x',
  name: 'X',
  authorizeUrl: 'https://x.com/i/oauth2/authorize',
  tokenUrl: 'https://api.x.com/2/oauth2/token',
  scope: 'users.read tweet.read users.email',
  tokenAuth: 'basic',
  async profile(accessToken, fetchImpl) {
    const res = await fetchImpl('https://api.x.com/2/users/me?user.fields=confirmed_email', { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) throw new Error(`X returned ${res.status} for the profile`)
    const { data } = await res.json()
    return { subject: String(data.id), email: data.confirmed_email ?? null, emailVerified: !!data.confirmed_email }
  },
}
