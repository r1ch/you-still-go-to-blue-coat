// Durations in words. A year is 365 days throughout.
const UNITS = [
    ['year', 365 * 86400e3],
    ['week', 7 * 86400e3],
    ['day', 86400e3],
    ['hour', 3600e3],
    ['minute', 60e3],
    ['second', 1e3]
]

// The non-zero units, largest first; always at least "0 seconds"
export const split = millis => {
    let left = Math.max(0, millis)
    const parts = UNITS.map(([unit, size]) => {
        const count = Math.floor(left / size)
        left -= count * size
        return { unit, count, letter: unit[0] }
    }).filter(part => part.count > 0)
    return parts.length ? parts : [{ unit: 'second', count: 0, letter: 's' }]
}

// "2y 6w": the largest few units
export const brief = (millis, most = 2) =>
    split(millis).slice(0, most).map(({ count, letter }) => `${count}${letter}`).join(' ')

// "over 2 and a half years ago"
export const ago = millis => {
    if (millis < 1000) return 'just now'
    const [{ unit, count }] = split(millis)
    const size = UNITS.find(([name]) => name === unit)[1]
    const half = unit !== 'second' && (millis % size) / size >= 0.5 ? ' and a half' : ''
    return count === 1
        ? `over ${unit === 'hour' ? 'an' : 'a'} ${unit}${half} ago`
        : `over ${count}${half} ${unit}s ago`
}
