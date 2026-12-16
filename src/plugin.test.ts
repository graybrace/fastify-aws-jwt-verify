import { FetchError } from "aws-jwt-verify/error";
import { SimpleFetcher } from "aws-jwt-verify/https";
import Fastify, { FastifyInstance } from "fastify";
import FastifyAwsJwtVerify from "./index";
import { FastifyAwsJwtVerifyOptions } from "./options";
import { createToken, JWKS_BODY } from "./test/cognito";

// Only the network is faked: these run the real plugin and verification library
const fetchJwks = jest.spyOn(SimpleFetcher.prototype, 'fetch')

const POOL_1 = 'us-east-1_pool1'
const POOL_2 = 'us-east-1_pool2'
const pool = (userPoolId: string) => ({ clientId: 'client-1', tokenUse: 'access' as const, userPoolId })

const SINGLE: FastifyAwsJwtVerifyOptions = { tokenProvider: 'Bearer', ...pool(POOL_1) }
const MULTI: FastifyAwsJwtVerifyOptions = { tokenProvider: 'Bearer', pools: [ pool(POOL_1), pool(POOL_2) ] }

let fastify: FastifyInstance

beforeEach(() => {
    fetchJwks.mockReset()
    fetchJwks.mockImplementation(async() => new TextEncoder().encode(JWKS_BODY).buffer as ArrayBuffer)
    fastify = Fastify()
})

afterEach(() => fastify.close())

const get = (path: string, token?: string) => fastify.inject({
    headers: token ? { authorization: `Bearer ${token}` } : {},
    path
})

describe.each([
    [ 'single user pool', SINGLE, [ POOL_1 ] ],
    [ 'multiple user pools', MULTI, [ POOL_1, POOL_2 ] ]
])('%s', (_, options, userPoolIds) => {
    beforeEach(async() => {
        await fastify.register(FastifyAwsJwtVerify, options)
        const { auth } = fastify
        fastify.get('/public', () => 'ok')
        fastify.get('/require', { onRequest: auth.require() }, req => req.user.sub)
        fastify.get('/groups', { onRequest: auth.groups('Admins', 'Mods') }, () => 'ok')
        fastify.get('/require-groups', { onRequest: auth.require({ groups: 'Admins' }) }, () => 'ok')
        fastify.get('/no-groups', { onRequest: auth.groups() }, () => 'ok')
        fastify.get('/client', { onRequest: auth.client('client-2') }, () => 'ok')
    })

    test('only guarded routes need a token', async() => {
        expect((await get('/public')).statusCode).toBe(200)
        for (const path of [ '/require', '/groups', '/client' ]) {
            expect((await get(path)).statusCode).toBe(401)
        }
    })

    test.each(userPoolIds)('enforces overrides for tokens from %s', async userPoolId => {
        const user = createToken(userPoolId, { 'cognito:groups': [ 'Users' ] })
        const admin = createToken(userPoolId, { 'cognito:groups': [ 'Admins' ] })
        const client2 = createToken(userPoolId, { client_id: 'client-2' })

        const res = await get('/require', user)
        expect(res.statusCode).toBe(200)
        expect(res.body).toBe('user-1')
        expect((await get('/require', client2)).statusCode).toBe(403)

        for (const path of [ '/groups', '/require-groups' ]) {
            expect((await get(path, user)).statusCode).toBe(403)
            expect((await get(path, client2)).statusCode).toBe(403)
            expect((await get(path, admin)).statusCode).toBe(200)
        }
        expect((await get('/no-groups', admin)).statusCode).toBe(403)

        expect((await get('/client', user)).statusCode).toBe(403)
        expect((await get('/client', client2)).statusCode).toBe(200)
    })

    test('rejects invalid tokens', async() => {
        const [ header, , signature ] = createToken(POOL_1).split('.')
        const forged = [ header, createToken(POOL_1, { sub: 'other' }).split('.')[1], signature ].join('.')
        for (const token of [ 'garbage', forged, createToken(POOL_1, { exp: 1 }), createToken('us-east-1_other') ]) {
            expect((await get('/require', token)).statusCode).toBe(401)
        }
    })

    test('fetches signing keys once across requests and routes', async() => {
        const token = createToken(POOL_1, { 'cognito:groups': [ 'Admins' ] })
        for (const path of [ '/require', '/require', '/groups' ]) {
            expect((await get(path, token)).statusCode).toBe(200)
        }
        expect(fetchJwks).toHaveBeenCalledTimes(1)
    })

    test('signing key outage gives a generic 503, then recovers', async() => {
        fetchJwks.mockRejectedValueOnce(new FetchError('https://internal', 'connection refused'))
        const res = await get('/require', createToken(POOL_1))
        expect(res.statusCode).toBe(503)
        expect(res.body).not.toContain('refused')
        expect((await get('/require', createToken(POOL_1))).statusCode).toBe(200)
    })
})

test('customJwtCheck rejection stays Unauthorized', async() => {
    await fastify.register(FastifyAwsJwtVerify, {
        ...SINGLE,
        customJwtCheck: () => { throw new Error('custom rejection') }
    } as FastifyAwsJwtVerifyOptions)
    fastify.get('/', { onRequest: fastify.auth.require() }, () => 'ok')
    expect((await get('/', createToken(POOL_1))).statusCode).toBe(401)
})

test('invalid options throw during registration', async() => {
    await expect(async() => await fastify.register(FastifyAwsJwtVerify, { ...SINGLE, userPoolId: '' }))
        .rejects.toThrow('userPoolId is required')
})

test('malformed user pool ID throws when creating a handler', async() => {
    await fastify.register(FastifyAwsJwtVerify, { ...SINGLE, userPoolId: 'nope' })
    expect(() => fastify.auth.require()).toThrow('Invalid Cognito User Pool ID')
})
