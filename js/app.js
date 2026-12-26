import { getAll, getHistory, postAttendee, postVisit } from 'ysgtb/api'
import { colourOf, drawChart } from 'ysgtb/chart'
import { ago, split } from 'ysgtb/format'
import { records } from 'ysgtb/records'
import { session } from 'ysgtb/session'
import { history, standings } from 'ysgtb/stats'
import { watchVersion } from 'ysgtb/version'

const { computed, createApp, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } = Vue

const REFRESH = 5 * 60e3
const tidy = name => {
    const trimmed = name.trim()
    return trimmed && trimmed[0].toUpperCase() + trimmed.slice(1)
}

// "2y 6w", with the units raised; `most` keeps only the largest few
const Duration = {
    props: { millis: Number, most: Number },
    setup: props => ({ parts: computed(() => split(props.millis).slice(0, props.most)) }),
    template: `<span><template v-for="part in parts" :key="part.unit">{{ part.count }}<sup>{{ part.letter }}</sup>{{ ' ' }}</template></span>`
}

const Headline = {
    props: { attendee: Object, now: Number },
    emits: ['saved', 'editing'],
    setup(props, { emit }) {
        const draft = ref(props.attendee.name)
        const status = ref('idle') // idle | signing-in | saving
        const problem = ref('')
        const button = useTemplateRef('button')
        const signedIn = ref(false)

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
            signedIn.value = true
            postVisit().catch(error => console.error(`Visit not recorded: ${error.message}`))
            if (status.value === 'signing-in') {
                status.value = 'idle'
                save()
            }
        })

        return { ago, canSave, changed, draft, name, problem, reset, save, signedIn, status }
    },
    template: `
        <form class="jumbotron" @submit.prevent="save" @keydown.esc="reset">
            <div class="container">
                <h1 class="display-4 mb-4">
                    <input v-model="draft" class="form-control form-control-lg col-6 col-md-3 attendee-name" :class="{ 'btn-outline-success': !signedIn }"
                        aria-label="Who still goes to Blue Coat" maxlength="30" autocomplete="off" autocapitalize="words" spellcheck="false"
                        enterkeyhint="done" :disabled="status === 'saving'">
                    still {{ name === 'You' ? 'go' : 'goes' }} to Blue Coat
                </h1>
                <p v-if="!changed" class="lead"><i>according to {{ attendee.reporter }}, {{ ago(now - attendee.identifier) }}</i></p>
                <p v-else class="lead">
                    <button type="submit" class="btn btn-success" :disabled="!canSave">{{ status === 'saving' ? 'Saving…' : 'Save' }}</button>
                    <button type="button" class="btn btn-link" @click="reset">Cancel</button>
                </p>
                <div v-show="status === 'signing-in'" ref="button"></div>
                <p v-if="problem" class="text-danger" role="alert">{{ problem }}</p>
            </div>
        </form>`
}

const Standings = {
    components: { Duration },
    props: { rows: Array },
    setup: () => ({ colourOf }),
    template: `
        <ul class="list-group">
            <li v-for="row in rows" :key="row.name" class="list-group-item" :class="{ active: row.current, 'image-background': row.current }">
                <div class="d-flex justify-content-between">
                    <h5 class="mb-1"><span :style="{ color: colourOf(row.name) }">•</span>&nbsp;{{ row.name }}</h5>
                    <duration :millis="row.total" />
                </div>
                <div class="d-flex justify-content-between">
                    <small><b>Longest: </b><duration :millis="row.longest" /></small>
                    <small v-if="row.gap !== null"><b>Lead: </b><span :class="row.gap >= 0 ? 'green' : 'red'">{{ row.gap >= 0 ? '+' : '-' }}<duration :millis="Math.abs(row.gap)" :most="2" /></span></small>
                </div>
            </li>
        </ul>`
}

const Chart = {
    props: { times: Array, rows: Array, current: String, now: Number },
    setup(props) {
        const holder = useTemplateRef('holder')
        const detail = ref(false)
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches
        let drawn = false

        const draw = () => {
            const space = holder.value.clientWidth
            if (!space) return
            const width = detail.value ? Math.max(space, 3600) : space
            const height = Math.round(Math.min(560, Math.max(320, space * 0.45)))
            const { scrollLeft } = holder.value
            drawChart(holder.value, history(props.times, props.rows, props.now), props.current, { width, height, animate: !drawn && !still })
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
        // The rows tick every second; the lines only need a minute
        watch([() => props.times, () => Math.floor(props.now / 60e3)], draw)
        watch(detail, () => {
            draw()
            holder.value.scrollLeft = holder.value.scrollWidth
        })
        return { detail }
    },
    template: `
        <section class="chart">
            <div ref="holder" class="svgHolder" tabindex="0" aria-label="Chart"></div>
            <div class="container text-right">
                <button type="button" class="btn btn-link btn-sm" :aria-pressed="detail" @click="detail = !detail">{{ detail ? 'Show it all' : 'Look closer' }}</button>
            </div>
        </section>`
}

const Records = {
    components: { Duration },
    props: { facts: Object },
    setup(props) {
        const day = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        const hour = value => `${value % 12 || 12}${value < 12 ? 'am' : 'pm'}`

        const lines = computed(() => {
            const { since, handovers, busiest, peak, longest, shortest, away, milestone, guests, slips } = props.facts
            const examples = [...new Set(slips)].filter(slip => slip.length > 3).slice(-3).join(', ') || slips[0]
            return [
                { label: 'Handovers', value: handovers, note: `since ${day(since)}` },
                busiest && { label: 'Busiest day', value: busiest.count, note: `handovers on ${day(busiest.day)}` },
                peak && { label: 'Peak time', value: hour(peak.hour), note: `${peak.count} handovers in that hour` },
                { label: 'Longest stint', millis: longest.length, who: longest.name, note: `from ${day(longest.from)}` },
                shortest && { label: 'Shortest stint', millis: shortest.length, who: shortest.name, note: day(shortest.from) },
                away && { label: 'Longest since signing in', millis: away.length, who: away.name, note: `last seen ${day(away.at)}` },
                milestone && { label: 'Next milestone', value: `${milestone.years} year${milestone.years === 1 ? '' : 's'}`, who: milestone.name, note: `on ${day(milestone.at)}` },
                guests.length && { label: 'Best guest', millis: guests[0].length, note: guests[0].name },
                slips.length && { label: 'Slips of the keyboard', value: slips.length, note: `including ${examples}` }
            ].filter(Boolean)
        })
        const names = computed(() => props.facts.blame.map(row => row.reporter))
        const colour = name => name === 'Others' ? 'var(--others)' : colourOf(name)
        const percent = share => `${Math.round(share * 100)}%`
        return { colour, lines, names, percent }
    },
    template: `
        <section class="container records">
            <ul class="list-group">
                <li v-for="line in lines" :key="line.label" class="list-group-item">
                    <div class="d-flex justify-content-between">
                        <h5 class="mb-1">{{ line.label }}</h5>
                        <duration v-if="line.millis" :millis="line.millis" :most="2" />
                        <span v-else>{{ line.value }}</span>
                    </div>
                    <small><template v-if="line.who"><span :style="{ color: colour(line.who) }">•</span>&nbsp;<b>{{ line.who }}</b>, </template>{{ line.note }}</small>
                </li>
            </ul>
            <div class="row">
                <div class="col-md-6">
                    <h5>Year by year</h5>
                    <div v-for="{ year, shares } in facts.years" :key="year" class="year">
                        <small>{{ year }}</small>
                        <div v-for="{ name, share } in shares.filter(entry => entry.share >= .005)" :key="name"
                            :style="{ flexGrow: share, background: colour(name) }" :title="name + ' ' + percent(share)"></div>
                    </div>
                    <small><span v-for="name in [...names, 'Others']" :key="name" class="mr-3"><span :style="{ color: colour(name) }">•</span>&nbsp;{{ name }}</span></small>
                </div>
                <div class="col-md-6">
                    <h5>Who says who</h5>
                    <table class="table table-sm">
                        <thead><tr><th scope="col">According to</th><th v-for="name in names" :key="name" scope="col"><span :style="{ color: colour(name) }">•</span>&nbsp;{{ name }}</th></tr></thead>
                        <tbody>
                            <tr v-for="{ reporter, counts } in facts.blame" :key="reporter">
                                <th scope="row">{{ reporter }}</th>
                                <td v-for="{ name, count } in counts" :key="name">{{ count }}</td>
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
        const data = shallowRef(null)
        const entries = shallowRef([])
        const failed = ref(false)
        const editing = ref(false)
        const now = ref(Date.now())

        const refresh = async () => {
            try {
                data.value = await getAll()
                failed.value = false
                document.title = `${data.value.attendee.name} still goes to Blue Coat`
            } catch (error) {
                failed.value = true
                console.error(`Refresh failed: ${error.message}`)
            }
        }
        const saved = async attendee => {
            data.value = { ...data.value, attendee }
            await refresh()
            // The previous attendee's total is added up in the background just after a change
            setTimeout(refresh, 5e3)
        }

        // The full history only changes when the attendee does
        watch(() => data.value?.attendee.identifier, async () => {
            try {
                entries.value = await getHistory()
            } catch (error) {
                console.error(`History failed: ${error.message}`)
            }
        })

        refresh()
        setInterval(refresh, REFRESH)
        setInterval(() => { now.value = Date.now() }, 1000)
        watchVersion(() => editing.value)

        const minute = computed(() => Math.floor(now.value / 60e3) * 60e3)
        return {
            data, editing, failed, now, refresh, saved,
            rows: computed(() => data.value ? standings(data.value, now.value) : []),
            facts: computed(() => data.value && records(entries.value, standings(data.value, minute.value), minute.value))
        }
    },
    template: `
        <headline v-if="data" :attendee="data.attendee" :now="now" @saved="saved" @editing="editing = $event" />
        <div v-else-if="failed" class="jumbotron">
            <div class="container">
                <h1 class="display-4">Nobody knows who still goes to Blue Coat</h1>
                <button type="button" class="btn btn-success" @click="refresh">Try again</button>
            </div>
        </div>
        <main v-if="rows.length">
            <div class="container"><standings :rows="rows" /></div>
            <chart :times="data.times" :rows="rows" :current="data.attendee.name" :now="now" />
            <records v-if="facts" :facts="facts" />
        </main>`
}).mount('#app')
