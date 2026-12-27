import test from 'node:test'
import assert from 'node:assert/strict'
import { toStints } from '../js/records.js'
import { runningTotals, standings } from '../js/stats.js'

const entries = [
    ['0', 'Tom', 'Rich'], ['400', 'Rich', 'Tom'], ['700', 'Bagpuss', 'Rich'], ['710', 'You', 'Rich'],
    ['720', null, 'Tom'], ['730', 'tom ', 'Nick'], ['900', 'Nick', 'Rich']
]
const visits = [{ identifier: 'Tom', time: '900' }]

test('totals, longest stints and gaps, with the current stint counted', () => {
    const rows = standings(toStints(entries, 1500), visits)
    assert.deepEqual(rows.map(({ name, current, total, longest, gap }) => [name, current, total, longest, gap]),
        [['Nick', true, 600, 600, null], ['Tom', false, 570, 400, 30], ['Rich', false, 300, 300, 300]])
    assert.deepEqual(rows.map(row => row.lastSeen), [null, 900, null])
})
test('someone outside the table leaves no gaps to show', () => {
    const rows = standings(toStints([...entries, ['1500', 'Zippy', 'Tom']], 1510), visits)
    assert.deepEqual(rows.map(({ name, current, gap }) => [name, current, gap]),
        [['Nick', false, null], ['Tom', false, null], ['Rich', false, null]])
})
test('no history, no table', () => assert.deepEqual(standings([], []), []))

test('running totals start at nothing and end at the standings', () => {
    const stints = toStints(entries, 1500)
    const { points } = runningTotals(stints, ['Nick', 'Tom', 'Rich'])
    assert.equal(points.length, stints.length + 1)
    assert.deepEqual(points[0], { at: 0, totals: { Nick: 0, Tom: 0, Rich: 0 } })
    assert.deepEqual(points.at(-1), { at: 1500, totals: { Nick: 600, Tom: 570, Rich: 300 } })
})
test('running totals can stop early', () => {
    const { stints, points } = runningTotals(toStints(entries, 1500), ['Tom', 'Rich'], 500)
    assert.deepEqual(stints.map(({ name, to }) => [name, to]), [['Tom', 400], ['Rich', 500]])
    assert.deepEqual(points.at(-1), { at: 500, totals: { Tom: 400, Rich: 100 } })
})
