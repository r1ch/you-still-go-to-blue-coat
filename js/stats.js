// The table and the chart, worked out from the stints that records.js makes of the history

const PLACES = 3

export const standings = (stints, visits) => {
    const people = new Map()
    for (const { name, length } of stints) {
        if (!name || name === 'You') continue
        const { total, longest } = people.get(name) || { total: 0, longest: 0 }
        people.set(name, { total: total + length, longest: Math.max(longest, length) })
    }
    const current = stints.at(-1)?.name
    const leaders = [...people].sort(([, a], [, b]) => b.total - a.total).slice(0, PLACES)
    const theirs = leaders.find(([name]) => name === current)?.[1].total
    return leaders.map(([name, { total, longest }]) => ({
        name,
        current: name === current,
        total,
        longest,
        // Positive: the current attendee is ahead of this one
        gap: name === current || theirs === undefined ? null : theirs - total,
        lastSeen: Number(visits.find(visit => visit.identifier === name)?.time) || null
    }))
}

// Everyone's running total at each handover, up to `until`
export const runningTotals = (stints, names, until = Infinity) => {
    const totals = Object.fromEntries(names.map(name => [name, 0]))
    const shown = stints.filter(stint => stint.from < until)
        .map(stint => ({ ...stint, to: Math.min(stint.to, until) }))
    const points = shown.map(({ name, from, to }) => {
        const point = { at: from, totals: { ...totals } }
        if (Object.hasOwn(totals, name)) totals[name] += to - from
        return point
    })
    if (shown.length) points.push({ at: shown.at(-1).to, totals: { ...totals } })
    return { stints: shown, points }
}
