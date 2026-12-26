import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { createVerifier } from '../restHandler/auth.mjs'
import { createHandler } from '../restHandler/app.mjs'

const NOW = 1_800_000_000_000
const google = generateKeyPairSync('rsa', { modulusLength: 2048 })
const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...google.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const good = { iss: 'https://accounts.google.com', aud: 'client', hd: 'bradi.sh', exp: NOW / 1000 + 60, given_name: 'Tom' }
const token = (claims = {}, { key = google.privateKey, header = {} } = {}) => {
    const body = `${b64({ alg: 'RS256', kid: 'k1', ...header })}.${b64({ ...good, ...claims })}`
    return `${body}.${sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`
}

const setup = (rows = {}) => {
    const stored = []
    const handler = createHandler({
        now: () => NOW,
        query: async ({ recordType, limit }) => (rows[recordType] || []).slice(0, limit),
        put: async item => stored.push(item),
        verifyToken: createVerifier({ clientId: 'client', domain: 'bradi.sh', now: () => NOW, fetchKeys: async () => [jwk] })
    })
    const post = (path, body, auth = `Bearer ${token()}`, base64 = true) => handler({
        httpMethod: 'POST', path, headers: { Authorization: auth }, isBase64Encoded: base64,
        body: base64 ? Buffer.from(JSON.stringify(body)).toString('base64') : JSON.stringify(body)
    })
    return { handler, post, stored }
}

test('a signed-in person can set the attendee; the reporter comes from the token', async () => {
    for (const base64 of [true, false]) {
        const { post, stored } = setup()
        const response = await post('/attendees', { attendee: { name: ' Nick ' }, reporter: { name: 'Mallory' } }, undefined, base64)
        assert.equal(response.statusCode, 200)
        assert.deepEqual(stored, [{ recordType: 'ATTENDEE', identifier: String(NOW), name: 'Nick', reporter: 'Tom' }])
    }
})

test('visits are recorded under the signed-in name only', async () => {
    const { post, stored } = setup()
    assert.equal((await post('/visits', { name: 'Mallory' })).statusCode, 200)
    assert.deepEqual(stored, [{ recordType: 'VISIT', identifier: 'Tom', time: String(NOW) }])
})

test('bad sign-ins are refused', async () => {
    const [head, , signature] = token().split('.')
    const cases = {
        missing: '', basic: 'Basic abc', garbage: 'Bearer a.b.c', short: 'Bearer abc',
        otherKey: `Bearer ${token({}, { key: stranger.privateKey })}`,
        tampered: `Bearer ${head}.${b64({ ...good, given_name: 'Rich' })}.${signature}`,
        algNone: `Bearer ${b64({ alg: 'none' })}.${b64(good)}.`,
        hs256: `Bearer ${token({}, { header: { alg: 'HS256' } })}`,
        unknownKey: `Bearer ${token({}, { header: { kid: 'k2' } })}`,
        expired: `Bearer ${token({ exp: NOW / 1000 - 1 })}`, noExpiry: `Bearer ${token({ exp: undefined })}`,
        audience: `Bearer ${token({ aud: 'other' })}`, issuer: `Bearer ${token({ iss: 'https://evil.example' })}`,
        domain: `Bearer ${token({ hd: 'example.com' })}`, gmail: `Bearer ${token({ hd: undefined })}`
    }
    for (const [name, auth] of Object.entries(cases)) {
        const { post, stored } = setup()
        assert.equal((await post('/attendees', { attendee: { name: 'Nick' } }, auth)).statusCode, 401, name)
        assert.equal(stored.length, 0, name)
    }
})

test('names are checked', async () => {
    for (const name of ['', '   ', '<script>', 'a'.repeat(31), 5, null, { S: 'x' }, 'x"y']) {
        const { post, stored } = setup()
        assert.equal((await post('/attendees', { attendee: { name } })).statusCode, 400, String(name))
        assert.equal(stored.length, 0)
    }
    for (const name of ['Nick', "O'Neil", 'Zoë', 'Mr Inches', '李']) {
        assert.equal((await setup().post('/attendees', { attendee: { name } })).statusCode, 200, name)
    }
    assert.equal((await setup().post('/attendees', null)).statusCode, 400)
})

test('/all survives old rows with no reporter or name', async () => {
    const { handler } = setup({
        ATTENDEE: [{ identifier: '30', name: 'Nick', reporter: 'Rich' }, { identifier: '20' }, { identifier: '10', name: 'Tom', reporter: '' }]
    })
    const response = await handler({ httpMethod: 'GET', path: '/all' })
    assert.equal(response.statusCode, 200)
    const [latest, , times] = JSON.parse(response.body)
    assert.equal(latest.name, 'Nick')
    assert.deepEqual(times, [
        { name: 'Tom', from: '10', reporter: '?', to: '20' },
        { name: '?', from: '20', reporter: '?', to: '30' },
        { name: 'Nick', from: '30', reporter: 'R', to: NOW }
    ])
})

test('an empty table, unknown paths and database errors get a clean answer', async () => {
    assert.equal((await setup().handler({ httpMethod: 'GET', path: '/all' })).statusCode, 200)
    for (const path of ['/', '/nope', '/constructor', '/__proto__']) assert.equal((await setup().handler({ httpMethod: 'GET', path })).statusCode, 404, path)
    assert.equal((await setup().handler({ httpMethod: 'PATCH', path: '/visits' })).statusCode, 404)
    const broken = createHandler({ query: async () => { throw new Error('secret detail') } })
    const quiet = console.error; console.error = () => {}
    const response = await broken({ httpMethod: 'GET', path: '/all' })
    console.error = quiet
    assert.equal(response.statusCode, 500)
    assert.doesNotMatch(response.body, /secret/)
})

test('history is every attendee, oldest first', async () => {
    const { handler } = setup({ ATTENDEE: [
        { recordType: 'ATTENDEE', identifier: '200', name: 'Nick', reporter: 'Rich' },
        { recordType: 'ATTENDEE', identifier: '100', name: null, reporter: 'Tom' }
    ] })
    const response = await handler({ httpMethod: 'GET', path: '/history' })
    assert.deepEqual(JSON.parse(response.body), [['100', null, 'Tom'], ['200', 'Nick', 'Rich']])
})
