import { API_URL } from 'ysgtb/config'
import { session } from 'ysgtb/session'

const request = async (path, options) => {
    const response = await fetch(API_URL + path, { signal: AbortSignal.timeout(20e3), ...options })
    const body = await response.json().catch(() => ({}))
    if (response.ok) return body
    if (response.status === 401) session.clear()
    throw Object.assign(new Error(body.error || body.message || `Error ${response.status}`), { status: response.status })
}

const post = (path, body = {}) => request(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
})

export const getAll = async () => {
    const [attendee, attendances, times, visits] = await request('/all')
    return { attendee, attendances, times, visits }
}
export const getHistory = () => request('/history')
export const postAttendee = name => post('/attendees', { attendee: { name } })
export const postVisit = () => post('/visits')
