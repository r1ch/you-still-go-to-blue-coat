// Pages left open pick up new builds by themselves
const current = document.querySelector('meta[name=revision]').content

export const watchVersion = isBusy => setInterval(async () => {
    if (document.hidden || isBusy()) return
    try {
        const response = await fetch(`/revision?${Date.now()}`)
        const latest = (await response.text()).trim()
        if (response.ok && latest && latest !== current && !isBusy()) location.reload()
    } catch (error) {
        console.log(`Version check failed: ${error.message}`)
    }
}, 5 * 60e3)
