import { AuthError } from './auth.mjs'

const NAME = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} '’.-]{0,29}$/u

const reply = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify(body)
})

const parseBody = event => {
    if (!event.body) return {}
    // The API treats every type as binary, so bodies arrive base64 encoded
    const text = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body
    try {
        return JSON.parse(text) ?? {}
    } catch {
        return {}
    }
}

const bearer = headers => {
    const [, value] = Object.entries(headers || {}).find(([name]) => name.toLowerCase() === 'authorization') || []
    return /^Bearer (\S+)$/.exec(value || '')?.[1]
}

export const createHandler = ({ query, put, verifyToken, now = Date.now }) => {
    const attendees = limit => query({ recordType: 'ATTENDEE', limit })
    const latest = async () => (await attendees(1))[0]
    const attendances = () => query({ recordType: 'ATTENDANCE', index: 'index', limit: 3 })
    const visits = () => query({ recordType: 'VISIT', limit: 10 })
    const times = async () => {
        const newestFirst = await attendees(60)
        return newestFirst.map((attendee, i) => ({
            name: attendee.name || '?',
            from: attendee.identifier,
            reporter: (attendee.reporter || '?')[0],
            to: i ? newestFirst[i - 1].identifier : now()
        })).reverse()
    }

    // Everything ever, kept small: the page works its records out from this
    const history = async () => (await query({ recordType: 'ATTENDEE' }))
        .map(({ identifier, name, reporter }) => [identifier, name, reporter]).reverse()

    const reads = {
        '/all': () => Promise.all([latest(), attendances(), times(), visits()]),
        '/attendees/latest': latest,
        '/attendances': attendances,
        '/times': times,
        '/visits': visits,
        '/history': history
    }

    const writes = {
        '/attendees': async (body, reporter) => {
            const name = typeof body.attendee?.name === 'string' ? body.attendee.name.trim() : ''
            if (!NAME.test(name)) return reply(400, { error: 'That is not a name' })
            const item = { recordType: 'ATTENDEE', identifier: String(now()), name, reporter }
            await put(item)
            return reply(200, item)
        },
        '/visits': async (body, visitor) => {
            const item = { recordType: 'VISIT', identifier: visitor, time: String(now()) }
            await put(item)
            return reply(200, item)
        }
    }

    return async event => {
        const path = (event.path || '/').replace(/(.)\/$/, '$1')
        try {
            if (event.httpMethod === 'GET' && Object.hasOwn(reads, path)) return reply(200, await reads[path]())
            if (event.httpMethod === 'POST' && Object.hasOwn(writes, path)) {
                // Who is reporting comes from the verified sign-in, never from the body
                const claims = await verifyToken(bearer(event.headers))
                return await writes[path](parseBody(event), claims.given_name || claims.name || claims.email)
            }
            return reply(404, { error: 'Not found' })
        } catch (error) {
            if (error instanceof AuthError) {
                console.warn(`Refused ${path}: ${error.message}`)
                return reply(401, { error: 'Please sign in' })
            }
            console.error(error)
            return reply(500, { error: 'Something went wrong' })
        }
    }
}
