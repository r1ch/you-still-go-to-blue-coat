// Top: who was there when. Below: everyone's running total.
const BAND = 18
const AXIS = 24
const MARGIN = { top: 12, right: 54, bottom: 10, left: 30 }
const DAY = 86400e3
const SCALES = [[365 * DAY, 'y'], [7 * DAY, 'w'], [DAY, 'd']]
const LABEL_GAP = 16
const DOT_GAP = 15

const KNOWN = { N: 'var(--nick)', T: 'var(--tom)', R: 'var(--rich)' }
// By initial, so Nicholas and Nerbus count as Nick
export const colourOf = name => KNOWN[name?.[0]] || 'var(--other)'

const date = d3.timeFormat('%-d %b %Y')
const moment = d3.timeFormat('%-d %b %Y, %-H:%M')

// Nudge the names at the line ends apart so they never overlap
const spread = labels => {
    labels.sort((a, b) => a.y - b.y)
    labels.forEach((label, i) => {
        if (i) label.y = Math.max(label.y, labels[i - 1].y + LABEL_GAP)
    })
    return labels
}

export const drawChart = (element, { stints, points }, current, { width, height, open, dots, motto, animate }) => {
    const right = width - MARGIN.right
    const top = MARGIN.top + BAND + AXIS + 14
    const bottom = height - MARGIN.bottom
    const names = Object.keys(points[0].totals)

    const x = d3.scaleTime([points[0].at, points.at(-1).at], [MARGIN.left, right])
    const y = d3.scaleLinear([0, d3.max(Object.values(points.at(-1).totals))], [bottom, top])

    const svg = d3.create('svg').attr('width', width).attr('height', height).attr('role', 'img')
        .attr('aria-label', `Running totals since ${date(points[0].at)}`)

    // Whole years up the side, or weeks or days when there are not two of them
    const most = y.domain()[1]
    const [size, letter] = SCALES.find(([size]) => most >= 2 * size) || SCALES.at(-1)
    const marks = d3.range(1, Math.floor(most / size) + 1)
    const grid = svg.append('g').attr('class', 'grid').selectAll('g').data(marks).join('g')
        .attr('transform', mark => `translate(0,${y(mark * size)})`)
    grid.append('line').attr('x1', MARGIN.left).attr('x2', right)
    grid.append('text').attr('x', MARGIN.left - 6).attr('dy', '.32em').text(mark => `${mark}${letter}`)

    svg.append('g').attr('shape-rendering', 'crispEdges').selectAll('rect').data(stints).join('rect')
        .attr('x', stint => x(stint.from)).attr('y', MARGIN.top)
        .attr('width', stint => Math.max(0, x(stint.to) - x(stint.from))).attr('height', BAND)
        .style('fill', stint => colourOf(stint.name))
        .append('title').text((stint, i) =>
            `${stint.name || 'Nobody'}: ${moment(stint.from)} to ${open && i === stints.length - 1 ? 'now' : moment(stint.to)}, according to ${stint.reporter || 'nobody'}`)

    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${MARGIN.top + BAND})`)
        .call(d3.axisBottom(x).ticks(Math.max(3, Math.floor(width / 90)), open ? undefined : '%-d %b').tickSizeOuter(0))

    const lines = svg.append('g').selectAll('path').data(names).join('path')
        .attr('class', name => `line ${name === current ? 'current' : ''}`)
        .attr('id', (_, i) => `line-${i}`)
        .style('stroke', colourOf)
        .attr('d', name => d3.line(point => x(point.at), point => y(point.totals[name]))(points))
    lines.filter(name => name === current).raise()

    // A dot at each handover, with the initial of whoever reported it, when there is room
    if (dots) {
        let last = -Infinity
        const handovers = stints
            .map((stint, i) => ({ ...stint, total: points[i].totals[stint.name] }))
            .filter(stint => stint.total !== undefined)
            .filter(stint => {
                if (x(stint.from) - last < DOT_GAP) return false
                last = x(stint.from)
                return true
            })
        const circles = svg.append('g').attr('class', 'reporters').selectAll('g').data(handovers).join('g')
            .attr('transform', stint => `translate(${x(stint.from)},${y(stint.total)})`)
        circles.append('circle').attr('r', 7).style('stroke', stint => colourOf(stint.name))
        circles.append('text').attr('dy', '.35em').text(stint => stint.reporter?.[0])
    }

    const ends = spread(names.map(name => ({ name, y: y(points.at(-1).totals[name]) })))
    svg.append('g').attr('class', 'ends').selectAll('text').data(ends).join('text')
        .attr('x', right + 8).attr('y', end => end.y).attr('dy', '.32em')
        .style('fill', end => colourOf(end.name)).text(end => end.name)

    if (motto && names.includes(current)) {
        const words = svg.append('text').attr('class', 'motto').attr('dy', -8).append('textPath')
            .attr('href', `#line-${names.indexOf(current)}`)
            .attr('startOffset', animate ? '0%' : '97%')
            .style('fill', colourOf(current)).text('growing in grace')
        if (animate) words.transition().duration(5000).ease(d3.easeCubicOut).attr('startOffset', '97%')
    }

    element.replaceChildren(svg.node())
}
