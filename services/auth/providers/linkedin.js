// LinkedIn sign-in ("Sign In with LinkedIn using OpenID Connect", a product to add to the app).
// LinkedIn's web flow does not document PKCE, so it is left out; `state` still guards the return.
import { isTrue } from '../oauth.js'

export default {
  id: 'linkedin',
  name: 'LinkedIn',
  authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
  tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
  scope: 'openid email',
  pkce: false,
  async profile(accessToken, fetchImpl) {
    const res = await fetchImpl('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) throw new Error(`LinkedIn returned ${res.status} for the profile`)
    const p = await res.json()
    return { subject: String(p.sub), email: p.email ?? null, emailVerified: isTrue(p.email_verified) }
  },
}
