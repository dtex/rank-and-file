// Microsoft sign-in, for personal and work or school accounts.
// A work account's email is whatever its organisation's admin typed, so it only counts as
// verified when Microsoft says the organisation owns the domain (the xms_edov claim).
// In the app registration, add `email` and `xms_edov` as optional claims on the ID token.
import { isTrue, requireClaims } from '../oauth.js'

export default {
  id: 'microsoft',
  name: 'Microsoft',
  authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  scope: 'openid email',
  async profile(accessToken, fetchImpl, claims) {
    const c = requireClaims('Microsoft', claims)
    return { subject: String(c.sub), email: c.email ?? null, emailVerified: isTrue(c.xms_edov) || c.xms_edov === 1 || c.xms_edov === '1' }
  },
}
