import { getHistory, getVisits, postAttendee, postVisit } from 'ysgtb/api'
import { colourOf, drawChart } from 'ysgtb/chart'
import { ago, brief, split } from 'ysgtb/format'
import { records, toStints } from 'ysgtb/records'
import { session } from 'ysgtb/session'
import { runningTotals, standings } from 'ysgtb/stats'
import { watchVersion } from 'ysgtb/version'

const { computed, createApp, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } = Vue

const REFRESH = 5 * 60e3
const tidy = name => {
    const trimmed = name.trim()
    return trimmed && trimmed[0].toUpperCase() + trimmed.slice(1)
}

const Duration = {
    props: { millis: Number },
    setup: () => ({ split }),
    template: `<span class="duration"><span v-for="part in split(millis)" :key="part.unit">{{ part.count }}<small>{{ part.letter }}</small></span></span>`
}

const Headline = {
    props: { attendee: Object, now: Number },
    emits: ['saved', 'editing'],
    setup(props, { emit }) {
        const draft = ref(props.attendee.name)
        const status = ref('idle') // idle | signing-in | saving
        const problem = ref('')
        const button = useTemplateRef('button')

        const name = computed(() => tidy(draft.value))
        const changed = computed(() => name.value !== props.attendee.name)
        const canSave = computed(() => changed.value && !['', 'You'].includes(name.value) && status.value !== 'saving')

        watch(changed, value => emit('editing', value))
        // Someone else's change shows up, unless this one is half typed
        watch(() => props.attendee.name, (latest, before) => {
            if (name.value === before) draft.value = latest
        })

        const reset = () => {
            draft.value = props.attendee.name
            status.value = 'idle'
            problem.value = ''
        }
        const signIn = async () => {
            status.value = 'signing-in'
            await nextTick()
            try {
                await session.offer(button.value)
            } catch (error) {
                status.value = 'idle'
                problem.value = `${error.message}. Is something blocking it?`
            }
        }
        const save = async () => {
            if (!canSave.value) return
            problem.value = ''
            if (!session.token()) return signIn()
            status.value = 'saving'
            try {
                const saved = await postAttendee(name.value)
                draft.value = saved.name
                status.value = 'idle'
                emit('saved', saved)
            } catch (error) {
                if (error.status === 401) return signIn()
                status.value = 'idle'
                problem.value = `Not saved: ${error.message}`
            }
        }
        session.onSignIn(() => {
            postVisit().catch(error => console.error(`Visit not recorded: ${error.message}`))
            if (status.value === 'signing-in') {
                status.value = 'idle'
                save()
            }
        })

        return { ago, canSave, changed, draft, name, problem, reset, save, status }
    },
    template: `
        <form class="headline" @submit.prevent="save" @keydown.esc="reset">
            <h1>
                <input v-model="draft" aria-label="Who still goes to Blue Coat" maxlength="30" :size="Math.max(3, draft.length)"
                    autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" :disabled="status === 'saving'">
                still {{ name === 'You' ? 'go' : 'goes' }} to Blue&nbsp;Coat
            </h1>
            <p v-if="!changed" class="source">according to {{ attendee.reporter }}, {{ ago(now - attendee.identifier) }}</p>
            <div v-else class="actions">
                <button type="submit" :disabled="!canSave">{{ status === 'saving' ? 'Saving…' : 'Save' }}</button>
                <button type="button" class="quiet" @click="reset">Cancel</button>
            </div>
            <div v-show="status === 'signing-in'" class="sign-in">
                <p>Sign in to save it</p>
                <div ref="button"></div>
            </div>
            <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
        </form>`
}

const Standings = {
    components: { Duration },
    props: { rows: Array, now: Number },
    setup: props => ({
        ago,
        brief,
        colourOf,
        most: computed(() => props.rows[0].total),
        current: computed(() => props.rows.find(row => row.current)?.name)
    }),
    template: `
        <ol class="standings">
            <li v-for="row in rows" :key="row.name" :class="{ current: row.current }" :style="{ '--colour': colourOf(row.name) }">
                <div class="row">
                    <h2>{{ row.name }} <span v-if="row.current" class="badge">still there</span></h2>
                    <duration :millis="row.total" />
                </div>
                <div class="bar"><div :style="{ width: 100 * row.total / most + '%' }"></div></div>
                <p class="facts">
                    <span>Longest stint {{ brief(row.longest) }}</span>
                    <span v-if="row.gap !== null">{{ brief(Math.abs(row.gap)) }} {{ row.gap >= 0 ? 'behind' : 'ahead of' }} {{ current }}</span>
                    <span v-if="row.lastSeen">Last signed in {{ ago(now - row.lastSeen) }}</span>
                </p>
            </li>
        </ol>`
}

const VIEWS = [
    { id: 'all', label: 'All time' },
    { id: 'spring', label: 'Spring 2020' },
    { id: 'close', label: 'Close up' }
]
// Nine in ten of the handovers happened before this
const SPRING_END = new Date(2020, 5, 1).getTime()

const Chart = {
    props: { stints: Array, rows: Array, current: String },
    setup(props) {
        const holder = useTemplateRef('holder')
        const view = ref('all')
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches
        let drawn = false

        const draw = () => {
            const space = holder.value.clientWidth
            if (!space) return
            const close = view.value === 'close'
            const spring = view.value === 'spring'
            const { scrollLeft } = holder.value
            const names = props.rows.map(row => row.name)
            drawChart(holder.value, runningTotals(props.stints, names, spring ? SPRING_END : undefined), props.current, {
                width: close ? Math.max(space, 3600) : space,
                height: Math.round(Math.min(440, Math.max(300, space * 0.45))),
                open: !spring,
                dots: close,
                motto: !spring,
                animate: !drawn && !still
            })
            holder.value.scrollLeft = scrollLeft
            drawn = true
        }
        onMounted(() => {
            let width = 0
            new ResizeObserver(([{ contentRect }]) => {
                if (contentRect.width === width) return
                width = contentRect.width
                draw()
            }).observe(holder.value)
        })
        watch(() => props.stints, draw)
        watch(view, () => {
            draw()
            holder.value.scrollLeft = holder.value.scrollWidth
        })
        return { view, VIEWS }
    },
    template: `
        <section class="chart">
            <div class="row">
                <h2>The story so far</h2>
                <div class="views" role="group" aria-label="Chart view">
                    <button v-for="{ id, label } in VIEWS" :key="id" type="button" :aria-pressed="view === id" @click="view = id">{{ label }}</button>
                </div>
            </div>
            <div ref="holder" class="holder" tabindex="0" aria-label="Chart"></div>
        </section>`
}

const Records = {
    props: { facts: Object },
    setup(props) {
        const day = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        const hour = value => `${value % 12 || 12}${value < 12 ? 'am' : 'pm'}`
        const length = millis => millis < 10e3 ? `${(millis / 1000).toFixed(1)}s` : brief(millis)
        const percent = share => `${Math.round(share * 100)}%`

        const tiles = computed(() => {
            const { since, handovers, busiest, peak, longest, shortest, milestone, guests, slips } = props.facts
            return [
                { label: 'Handovers', value: handovers, note: `since ${day(since)}` },
                { label: 'Longest stint', value: length(longest.length), note: `${longest.name}, from ${day(longest.from)}` },
                shortest && { label: 'Shortest stint', value: length(shortest.length), note: `${shortest.name}, ${day(shortest.from)}` },
                busiest && { label: 'Busiest day', value: busiest.count, note: `handovers on ${day(busiest.day)}` },
                peak && { label: 'Peak time', value: hour(peak.hour), note: `${peak.count} handovers in that hour` },
                milestone && { label: 'Next milestone', value: `${milestone.years} year${milestone.years === 1 ? '' : 's'}`, note: `${milestone.name}, on ${day(milestone.at)}` },
                guests.length && { label: 'Best guest', value: guests[0].name, note: `stayed ${brief(guests[0].length)}` },
                slips.length && { label: 'Slips of the keyboard', value: slips.length, note: `including ${[...new Set(slips)].filter(slip => slip.length > 3).slice(-3).join(', ') || slips[0]}` }
            ].filter(Boolean)
        })
        const most = computed(() => Math.max(1, ...props.facts.blame.flatMap(row => row.counts.map(cell => cell.count))))
        const names = computed(() => props.facts.blame.map(row => row.reporter))
        const colour = name => name === 'Others' ? 'var(--other)' : colourOf(name)
        return { colour, most, names, percent, tiles }
    },
    template: `
        <section class="records">
            <h2>For the record</h2>
            <dl class="tiles">
                <div v-for="tile in tiles" :key="tile.label">
                    <dt>{{ tile.label }}</dt>
                    <dd><strong>{{ tile.value }}</strong> {{ tile.note }}</dd>
                </div>
            </dl>
            <div class="pair">
                <div class="panel">
                    <h3>Year by year</h3>
                    <ul class="years">
                        <li v-for="{ year, shares } in facts.years" :key="year">
                            <span>{{ year }}</span>
                            <div class="stack">
                                <div v-for="{ name, share } in shares.filter(entry => entry.share >= .005)" :key="name"
                                    :style="{ width: 100 * share + '%', background: colour(name) }"
                                    :title="name + ' ' + percent(share)"
                                ><span v-if="share >= .16">{{ percent(share) }}</span></div>
                            </div>
                        </li>
                    </ul>
                    <p class="legend"><span v-for="name in [...names, 'Others']" :key="name" :style="{ '--colour': colour(name) }">{{ name }}</span></p>
                </div>
                <div class="panel">
                    <h3>Who points the finger</h3>
                    <table>
                        <thead><tr><td></td><th v-for="name in names" :key="name" scope="col">at {{ name }}</th></tr></thead>
                        <tbody>
                            <tr v-for="{ reporter, counts } in facts.blame" :key="reporter">
                                <th scope="row">{{ reporter }}</th>
                                <td v-for="{ name, count } in counts" :key="name" :style="{ '--heat': 45 * count / most + '%', '--colour': colour(name) }">{{ count }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </section>`
}

createApp({
    components: { Headline, Standings, Chart, Records },
    setup() {
        const entries = shallowRef([])
        const visits = shallowRef([])
        const failed = ref(false)
        const editing = ref(false)
        const now = ref(Date.now())

        const refresh = async () => {
            try {
                [entries.value, visits.value] = await Promise.all([getHistory(), getVisits()])
                failed.value = false
            } catch (error) {
                failed.value = true
                console.error(`Refresh failed: ${error.message}`)
            }
        }
        // The reply says all there is to know, so there is nothing to fetch again
        const saved = ({ identifier, name, reporter }) => {
            entries.value = [...entries.value, [identifier, name, reporter]]
            visits.value = [{ identifier: reporter, time: identifier }, ...visits.value.filter(visit => visit.identifier !== reporter)]
        }

        const attendee = computed(() => {
            if (!entries.value.length) return null
            const [identifier, name, reporter] = entries.value.at(-1)
            return { identifier, name: tidy(name || '') || 'Nobody', reporter: reporter || 'nobody' }
        })
        watch(() => attendee.value?.name, name => { document.title = `${name} still goes to Blue Coat` })

        refresh()
        setInterval(refresh, REFRESH)
        setInterval(() => { now.value = Date.now() }, 1000)
        watchVersion(() => editing.value)

        // The table ticks every second; the chart and the records only need a minute
        const minute = computed(() => Math.floor(now.value / 60e3) * 60e3)
        const upTo = time => toStints(entries.value, Math.max(time, Number(attendee.value?.identifier) || 0))
        const stints = computed(() => upTo(minute.value))
        const settled = computed(() => standings(stints.value, visits.value))
        return {
            attendee, editing, failed, now, refresh, saved, settled, stints,
            rows: computed(() => standings(upTo(now.value), visits.value)),
            facts: computed(() => records(entries.value, settled.value, minute.value))
        }
    },
    template: `
        <header>
            <div class="wrap">
                <img src="/img/logo.png" alt="" width="104" height="153">
                <headline v-if="attendee" :attendee="attendee" :now="now" @saved="saved" @editing="editing = $event" />
                <div v-else class="headline">
                    <h1>{{ failed ? 'Nobody knows who' : 'Someone' }} still goes to Blue&nbsp;Coat</h1>
                    <div v-if="failed" class="actions"><button type="button" @click="refresh">Try again</button></div>
                    <p v-else class="source">finding out who…</p>
                </div>
            </div>
        </header>
        <main v-if="rows.length" class="wrap">
            <standings :rows="rows" :now="now" />
            <chart :stints="stints" :rows="settled" :current="attendee.name" />
            <records v-if="facts" :facts="facts" />
        </main>`
}).mount('#app')
