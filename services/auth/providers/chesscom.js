// Chess.com sign-in. Chess.com gives out client ids on application, and the secret is
// optional. There is no profile address to ask: who this is comes in the ID token.
// `profile` is asked for only for the username, which says whose games to read.
import { isTrue, requireClaims } from '../oauth.js'

export default {
  id: 'chesscom',
  name: 'Chess.com',
  authorizeUrl: 'https://oauth.chess.com/authorize',
  tokenUrl: 'https://oauth.chess.com/token',
  scope: 'openid profile email',
  needs: ['CLIENT_ID'],
  optional: ['CLIENT_SECRET'],
  async profile(accessToken, fetchImpl, claims) {
    const c = requireClaims('Chess.com', claims)
    return { subject: String(c.sub), email: c.email ?? null, emailVerified: isTrue(c.email_verified), username: c.preferred_username ?? null }
  },
}
