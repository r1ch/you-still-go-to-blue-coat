// The API's totals stop at the last handover; these bring them up to now

export const standings = ({ attendee, attendances, visits }, now) => {
    const stint = Math.max(0, now - Number(attendee.identifier))
    const rows = attendances.map(({ identifier: name, record, longest }) => {
        const current = name === attendee.name
        return {
            name,
            current,
            total: record + (current ? stint : 0),
            longest: Math.max(longest || 0, current ? stint : 0),
            lastSeen: Number(visits.find(visit => visit.identifier === name)?.time) || null
        }
    })
    const total = rows.find(row => row.current)?.total
    return rows
        // Positive: the current attendee is ahead of this one
        .map(row => ({ ...row, gap: row.current || total === undefined ? null : total - row.total }))
        .sort((a, b) => b.total - a.total)
}

// Who was there when, and everyone's running total at each handover, worked back from today's totals
export const history = (times, rows, now) => {
    const stints = times.map((time, i) => ({
        name: time.name,
        reporter: time.reporter,
        from: Number(time.from),
        to: i === times.length - 1 ? now : Number(time.to)
    }))
    const totals = Object.fromEntries(rows.map(row => [row.name, row.total]))
    const points = [{ at: now, totals: { ...totals } }]
    for (const { name, from, to } of stints.toReversed()) {
        if (name in totals) totals[name] -= to - from
        points.unshift({ at: from, totals: { ...totals } })
    }
    return { stints, points }
}
