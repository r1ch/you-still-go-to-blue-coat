// When someone new goes to Blue Coat, credit the previous attendee and tell GitHub to rebuild the page
export const createHandler = ({ latestUpTo, recordStint, dispatch }) => async event => {
    // Invoke by hand with {"selfTest": true} to check the GitHub token; no workflow listens for SELFTEST
    if (event.selfTest) return { github: await dispatch('SELFTEST') }

    for (const { eventName, dynamodb } of event.Records || []) {
        const image = dynamodb?.NewImage
        if (eventName !== 'INSERT' || image?.recordType?.S !== 'ATTENDEE') continue

        const [current, previous] = await latestUpTo(image.identifier.S)
        if (previous) {
            const stint = Number(current.identifier) - Number(previous.identifier)
            console.log(`${current.name} takes over; ${stint}ms to ${previous.name}`)
            await recordStint(previous.name, stint)
        }
        // The page title is cosmetic: a GitHub problem must not make the stream retry and count a stint twice
        await dispatch('ATTENDEE')
            .then(status => console.log(`GitHub: ${status}`))
            .catch(error => console.error(`GitHub: ${error.message}`))
    }
}
