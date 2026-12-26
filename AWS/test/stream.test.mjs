import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from '../streamProcessor/app.mjs'

const record = (recordType = 'ATTENDEE', eventName = 'INSERT') => ({
    eventName, dynamodb: { NewImage: { recordType: { S: recordType }, identifier: { S: '300' }, name: { S: 'Nick' } } }
})
const setup = (rows, dispatch = async () => 204) => {
    const calls = []
    const handler = createHandler({
        latestUpTo: async () => rows,
        recordStint: async (...args) => calls.push(['stint', ...args]),
        dispatch: async type => { calls.push(['dispatch', type]); return dispatch() }
    })
    return { handler, calls }
}
const two = [{ identifier: '300', name: 'Nick' }, { identifier: '100', name: 'Tom' }]

test('credits the previous attendee, then tells GitHub', async () => {
    const { handler, calls } = setup(two)
    await handler({ Records: [record()] })
    assert.deepEqual(calls, [['stint', 'Tom', 200], ['dispatch', 'ATTENDEE']])
})
test('the very first attendee has nobody to credit', async () => {
    const { handler, calls } = setup(two.slice(0, 1))
    await handler({ Records: [record()] })
    assert.deepEqual(calls, [['dispatch', 'ATTENDEE']])
})
test('a GitHub failure does not fail the event', async () => {
    const { handler } = setup(two, async () => { throw new Error('down') })
    await handler({ Records: [record()] })
})
test('ignores everything else', async () => {
    const { handler, calls } = setup(two)
    await handler({ Records: [record('VISIT'), record('ATTENDEE', 'MODIFY'), record('ATTENDANCE'), { eventName: 'REMOVE', dynamodb: {} }] })
    assert.deepEqual(calls, [])
})
