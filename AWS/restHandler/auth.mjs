// Verifies Google ID tokens (RS256) without any dependencies.
import { createPublicKey, verify } from 'node:crypto'

const CERTS = 'https://www.googleapis.com/oauth2/v3/certs'
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com']
const decode = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

export class AuthError extends Error {}

const fetchGoogleKeys = async () => {
    const response = await fetch(CERTS, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error(`Google certs: ${response.status}`)
    return (await response.json()).keys
}

export const createVerifier = ({ clientId, domain, fetchKeys = fetchGoogleKeys, now = Date.now }) => {
    let keys = [], fetched = 0

    const findKey = async kid => {
        const age = now() - fetched
        const known = keys.find(key => key.kid === kid)
        // Google rotates keys: refresh hourly, or for an unknown key at most once a minute
        if (age > 3600_000 || (!known && age > 60_000)) {
            keys = await fetchKeys()
            fetched = now()
        }
        return keys.find(key => key.kid === kid)
    }

    return async token => {
        let header, claims
        const parts = String(token || '').split('.')
        try {
            if (parts.length !== 3) throw new Error()
            header = decode(parts[0])
            claims = decode(parts[1])
        } catch {
            throw new AuthError('Malformed token')
        }
        if (header?.alg !== 'RS256') throw new AuthError('Unexpected algorithm')
        const jwk = await findKey(header.kid)
        if (!jwk) throw new AuthError('Unknown key')
        const signed = Buffer.from(`${parts[0]}.${parts[1]}`)
        const key = createPublicKey({ key: jwk, format: 'jwk' })
        if (!verify('RSA-SHA256', signed, key, Buffer.from(parts[2], 'base64url'))) throw new AuthError('Bad signature')
        if (!ISSUERS.includes(claims.iss)) throw new AuthError('Wrong issuer')
        if (claims.aud !== clientId) throw new AuthError('Wrong audience')
        if (!(claims.exp * 1000 > now())) throw new AuthError('Expired')
        if (claims.hd !== domain) throw new AuthError('Wrong domain')
        return claims
    }
}
