// The OAuth 2 authorization-code flow with PKCE, shared by every provider.
// A provider file gives the addresses, the scope and a `profile` function, which answers
// { subject, email, emailVerified } and, for a site games are read from, the `username` there.
// It may add:
//   needs / optional   the <ID>_… settings it reads from the environment (default: CLIENT_ID and CLIENT_SECRET)
//   pkce: false        for a provider that does not take PKCE
//   tokenAuth: 'basic' to send the client id and secret in an Authorization header, not the body
//   authorizeParams    extra values for the address the user is sent to
//   clientSecret(settings)  when the secret is made for each request, not stored
//   formPost: true     when the provider returns the user with a form POST, not a link
import { createHash, randomBytes } from 'node:crypto'

const b64 = (buf) => buf.toString('base64url')

/** Values to remember (in a signed cookie) between sending the user away and their return. */
export function newAttempt() {
  return { state: b64(randomBytes(24)), verifier: b64(randomBytes(32)) }
}

export function authorizeUrl(provider, { clientId }, { state, verifier }, redirectUri) {
  const url = new URL(provider.authorizeUrl)
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: provider.scope,
    state,
    ...(provider.pkce === false ? {} : { code_challenge: b64(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256' }),
    ...provider.authorizeParams,
  })
  return url.href
}

/**
 * What an ID token says. It came straight from the provider's token endpoint over TLS,
 * which vouches for it, so the signature is not checked; that it was made for this app is.
 */
function idTokenClaims(idToken, clientId) {
  let claims
  try {
    claims = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString())
  } catch {
    throw new Error('the ID token could not be read')
  }
  if (![claims.aud].flat().includes(clientId)) throw new Error('the ID token was made for another app')
  return claims
}

/** Trade the code for an access token, then ask the provider who this is. */
export async function completeSignIn(provider, settings, { code, verifier }, redirectUri, fetchImpl = fetch) {
  const { clientId } = settings
  const clientSecret = provider.clientSecret ? provider.clientSecret(settings) : settings.clientSecret
  const basic = provider.tokenAuth === 'basic'
  const res = await fetchImpl(provider.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      ...(basic ? { Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` } : {}),
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      ...(basic ? {} : { client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}) }),
      ...(provider.pkce === false ? {} : { code_verifier: verifier }),
    }).toString(),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.access_token) throw new Error(`${provider.name} did not accept the sign-in (${body.error || res.status})`)
  const claims = body.id_token ? idTokenClaims(body.id_token, clientId) : null
  return provider.profile(body.access_token, fetchImpl, claims)
}

/** For providers whose answer is the ID token itself. */
export function requireClaims(provider, claims) {
  if (!claims?.sub) throw new Error(`${provider} sent no ID token`)
  return claims
}

export const isTrue = (v) => v === true || v === 'true'
