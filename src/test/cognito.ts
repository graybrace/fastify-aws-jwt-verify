import { generateKeyPairSync, sign } from "node:crypto";

const KID = 'test-key'
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })

/** Body of the JWKS endpoint, holding the key that signs test tokens */
export const JWKS_BODY = JSON.stringify({
    keys: [ { ...publicKey.export({ format: 'jwk' }), alg: 'RS256', kid: KID, use: 'sig' } ]
})

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** Create a genuinely signed Cognito access token */
export const createToken = (userPoolId: string, claims: object = {}) => {
    const now = Math.floor(Date.now() / 1000)
    const content = [
        { alg: 'RS256', kid: KID },
        {
            client_id: 'client-1',
            exp: now + 600,
            iat: now,
            iss: `https://cognito-idp.${userPoolId.split('_')[0]}.amazonaws.com/${userPoolId}`,
            sub: 'user-1',
            token_use: 'access',
            ...claims
        }
    ].map(encode).join('.')
    return `${content}.${sign('RSA-SHA256', Buffer.from(content), privateKey).toString('base64url')}`
}
