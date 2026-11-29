// Sign in with Apple. Two things differ from the others: the client secret is a short-lived
// token signed with the key from the Apple developer account, and asking for the email makes
// Apple return the user with a form POST. The client id is the Services ID.
import { sign } from 'node:crypto'
import { isTrue, requireClaims } from '../oauth.js'

const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

export default {
  id: 'apple',
  name: 'Apple',
  authorizeUrl: 'https://appleid.apple.com/auth/authorize',
  tokenUrl: 'https://appleid.apple.com/auth/token',
  scope: 'email',
  needs: ['CLIENT_ID', 'TEAM_ID', 'KEY_ID', 'PRIVATE_KEY'],
  authorizeParams: { response_mode: 'form_post' },
  formPost: true,
  clientSecret({ clientId, teamId, keyId, privateKey }, now = Date.now()) {
    const iat = Math.floor(now / 1000)
    const head = `${part({ alg: 'ES256', kid: keyId })}.${part({ iss: teamId, iat, exp: iat + 300, aud: 'https://appleid.apple.com', sub: clientId })}`
    // The key may be on one line in .env, with \n where the line breaks were.
    const signature = sign('sha256', Buffer.from(head), { key: privateKey.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' })
    return `${head}.${signature.toString('base64url')}`
  },
  async profile(accessToken, fetchImpl, claims) {
    const c = requireClaims('Apple', claims)
    return { subject: String(c.sub), email: c.email ?? null, emailVerified: isTrue(c.email_verified) }
  },
}
