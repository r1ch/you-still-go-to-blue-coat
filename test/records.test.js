import test from 'node:test'
import assert from 'node:assert/strict'
import { records, shareByYear, toStints } from '../js/records.js'

const at = (...args) => new Date(...args).getTime()
const DAY = 86400e3
const start = at(2024, 11, 30, 21)
const entries = [
    [String(start), 'Tom', 'Rich'],
    [String(start + 5e3), 'Tom', 'Rich'],
    [String(start + 10e3), 'Ri', 'Tom'],
    [String(start + 12e3), 'rich ', 'Tom'],
    [String(start + 20e3), null, 'Tom'],
    [String(start + 21e3), 'Bagpuss', 'Rich'],
    [String(start + 200e3), 'You', 'Rich'],
    [String(start + 201e3), 'Nick', 'Rich']
]
const now = start + 4 * DAY
const rows = [
    { name: 'Nick', current: true, total: 400 * DAY }, { name: 'Tom', total: 10, lastSeen: start - 5 }, { name: 'Rich', total: 8 }
]

test('repeats join up and names are tidied', () => {
    const stints = toStints(entries, now)
    assert.deepEqual(stints.map(stint => stint.name), ['Tom', 'Ri', 'Rich', null, 'Bagpuss', 'You', 'Nick'])
    assert.equal(stints[0].length, 10e3)
    assert.equal(stints.reduce((sum, stint) => sum + stint.length, 0), now - start)
})
test('records', () => {
    const facts = records(entries, rows, now)
    assert.equal(facts.handovers, 6)
    assert.deepEqual(facts.busiest, { day: at(2024, 11, 30), count: 6 })
    assert.deepEqual(facts.peak, { hour: 21, count: 6 })
    assert.equal(facts.longest.name, 'Nick')
    assert.deepEqual([facts.shortest.name, facts.shortest.length], ['Rich', 8e3])
    assert.deepEqual(facts.guests.map(guest => guest.name), ['Bagpuss'])
    assert.deepEqual(facts.away, { name: 'Tom', at: start - 5, length: 4 * DAY + 5 })
    assert.deepEqual(facts.slips, ['Ri'])
    assert.deepEqual(facts.milestone, { name: 'Nick', years: 2, at: now + 330 * DAY })
    assert.deepEqual(facts.blame.map(row => row.counts.map(cell => cell.count)), [[0, 0, 0], [0, 0, 1], [1, 1, 0]])
})
test('a stint over New Year is split between the years', () => {
    const [before, after] = shareByYear([
        { name: 'Tom', from: at(2024, 11, 31), to: at(2024, 11, 31, 12) },
        { name: 'Nick', from: at(2024, 11, 31, 12), to: at(2025, 0, 2) }
    ], ['Nick', 'Tom'])
    assert.deepEqual(before.shares.map(({ share }) => share), [0.5, 0.5, 0])
    assert.deepEqual(after.shares.map(({ share }) => share), [1, 0, 0])
})
test('nothing to say about an empty history', () => assert.equal(records([], rows, now), null))
