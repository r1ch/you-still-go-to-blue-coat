// Facts from the full history: [[from, name, reporter], …], oldest first

const DAY = 86400e3
const YEAR = 365 * DAY
const GUEST_STAY = 60e3

// "rich " is Rich; entries from the early days can have no name at all
const tidy = name => typeof name === 'string' && name.trim()
    ? name.trim()[0].toUpperCase() + name.trim().slice(1)
    : null

const dayOf = at => new Date(at).setHours(0, 0, 0, 0)

const tally = values => {
    const counts = new Map()
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1])
}

// Consecutive entries for the same person are one stint
export const toStints = (entries, now) => {
    const stints = []
    for (const [from, name, reporter] of entries) {
        const next = { name: tidy(name), reporter: tidy(reporter), from: Number(from) }
        if (stints.at(-1)?.name !== next.name) stints.push(next)
    }
    return stints.map((stint, i) => {
        const to = stints[i + 1]?.from ?? now
        return { ...stint, to, length: to - stint.from }
    })
}

export const shareByYear = (stints, people) => {
    const years = []
    for (const { name, from, to } of stints) {
        const who = people.includes(name) ? name : 'Others'
        for (let year = new Date(from).getFullYear(); year <= new Date(to).getFullYear(); year++) {
            const time = Math.min(to, new Date(year + 1, 0, 1)) - Math.max(from, new Date(year, 0, 1))
            let entry = years.find(entry => entry.year === year)
            if (!entry) years.push(entry = { year, total: 0, times: Object.fromEntries([...people, 'Others'].map(person => [person, 0])) })
            entry.times[who] += time
            entry.total += time
        }
    }
    return years.map(({ year, total, times }) => ({
        year,
        shares: Object.entries(times).map(([name, time]) => ({ name, share: total ? time / total : 0 }))
    }))
}

export const records = (entries, rows, now) => {
    const people = rows.map(row => row.name)
    const stints = toStints(entries, now)
    const theirs = stints.filter(stint => people.includes(stint.name))
    if (!theirs.length) return null

    const handovers = stints.slice(1)
    const outsiders = stints.filter(stint => stint.name && stint.name !== 'You' && !people.includes(stint.name))
    const finished = theirs.filter(stint => stint !== stints.at(-1))
    const byLength = (a, b) => a.length - b.length
    const [busiest] = tally(handovers.map(stint => dayOf(stint.from)))
    const [peak] = tally(handovers.map(stint => new Date(stint.from).getHours()))
    const current = rows.find(row => row.current)
    const milestone = current && Math.floor(current.total / YEAR) + 1

    const [away] = rows.filter(row => row.lastSeen).sort((a, b) => a.lastSeen - b.lastSeen)

    return {
        away: away && { name: away.name, at: away.lastSeen, length: now - away.lastSeen },
        since: stints[0].from,
        handovers: handovers.length,
        busiest: busiest && { day: busiest[0], count: busiest[1] },
        peak: peak && { hour: peak[0], count: peak[1] },
        longest: theirs.toSorted(byLength).at(-1),
        shortest: finished.toSorted(byLength)[0],
        milestone: current && { name: current.name, years: milestone, at: now + milestone * YEAR - current.total },
        guests: outsiders.filter(stint => stint.length >= GUEST_STAY).sort(byLength).reverse(),
        slips: outsiders.filter(stint => stint.length < GUEST_STAY).map(stint => stint.name),
        years: shareByYear(stints, people),
        // Who says it is whom: a row for each reporter
        blame: people.map(reporter => ({
            reporter,
            counts: people.map(name => ({
                name,
                count: stints.filter(stint => stint.reporter === reporter && stint.name === name).length
            }))
        }))
    }
}
