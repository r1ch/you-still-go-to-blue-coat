import test from 'node:test'
import assert from 'node:assert/strict'
import { ago, brief, split } from '../js/format.js'

const DAY = 86400e3
const YEAR = 365 * DAY

test('split adds back up to the whole, whatever the length', () => {
    const sizes = { year: YEAR, week: 7 * DAY, day: DAY, hour: 3600e3, minute: 60e3, second: 1e3 }
    for (const millis of [1e3, 364 * DAY, YEAR, YEAR * 3 + 82 * DAY + 5e3, 123456789e3])
        assert.equal(split(millis).reduce((sum, { unit, count }) => sum + count * sizes[unit], 0), millis)
})
test('split never goes empty or negative', () => {
    assert.deepEqual(split(0), [{ unit: 'second', count: 0, letter: 's' }])
    assert.deepEqual(split(-5000), split(0))
})
test('brief keeps the largest units', () => {
    assert.equal(brief(2 * YEAR + 14 * DAY + DAY), '2y 2w')
    assert.equal(brief(500), '0s')
})
test('ago', () => {
    assert.equal(ago(0), 'just now')
    assert.equal(ago(1000), 'over a second ago')
    assert.equal(ago(3600e3), 'over an hour ago')
    assert.equal(ago(1.5 * YEAR), 'over a year and a half ago')
    assert.equal(ago(2 * YEAR + 1), 'over 2 years ago')
    assert.equal(ago(2.6 * YEAR), 'over 2 and a half years ago')
})
