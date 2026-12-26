import test from 'node:test'
import assert from 'node:assert/strict'
import { history, standings } from '../js/stats.js'

const data = {
    attendee: { name: 'Nick', identifier: '1000', reporter: 'Rich' },
    attendances: [
        { identifier: 'Tom', record: 600, longest: 400 },
        { identifier: 'Rich', record: 300, longest: 300 },
        { identifier: 'Nick', record: 200, longest: 150 }
    ],
    visits: [{ identifier: 'Tom', time: '900' }]
}
const times = [
    { name: 'Nick', from: '800', to: '850', reporter: 'T' },
    { name: 'Bagpuss', from: '850', to: '900', reporter: 'R' },
    { name: 'Tom', from: '900', to: '1000', reporter: 'N' },
    { name: 'Nick', from: '1000', to: '1400', reporter: 'R' }
]

test('the current stint counts towards the total, the longest and the order', () => {
    const rows = standings(data, 1500)
    assert.deepEqual(rows.map(({ name, total, longest, gap }) => [name, total, longest, gap]),
        [['Nick', 700, 500, null], ['Tom', 600, 400, 100], ['Rich', 300, 300, 400]])
    assert.deepEqual(rows.map(row => row.lastSeen), [null, 900, null])
})
test('someone outside the table leaves no gaps to show', () => {
    const rows = standings({ ...data, attendee: { name: 'Bagpuss', identifier: '1000' } }, 1500)
    assert.deepEqual(rows.map(row => row.gap), [null, null, null])
    assert.deepEqual(rows.map(row => row.total), [600, 300, 200])
})
test('history works back from the totals and ends now', () => {
    const { stints, points } = history(times, standings(data, 1500), 1500)
    assert.equal(stints.at(-1).to, 1500)
    assert.deepEqual(points.map(point => [point.at, point.totals.Nick, point.totals.Tom, point.totals.Rich]), [
        [800, 150, 500, 300], [850, 200, 500, 300], [900, 200, 500, 300], [1000, 200, 600, 300], [1500, 700, 600, 300]
    ])
})
