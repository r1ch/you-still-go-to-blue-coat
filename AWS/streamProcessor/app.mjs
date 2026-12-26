// When someone new goes to Blue Coat, credit the previous attendee
export const createHandler = ({ latestUpTo, recordStint }) => async event => {
    for (const { eventName, dynamodb } of event.Records || []) {
        const image = dynamodb?.NewImage
        if (eventName !== 'INSERT' || image?.recordType?.S !== 'ATTENDEE') continue

        const [current, previous] = await latestUpTo(image.identifier.S)
        if (previous) {
            const stint = Number(current.identifier) - Number(previous.identifier)
            console.log(`${current.name} takes over; ${stint}ms to ${previous.name}`)
            await recordStint(previous.name, stint)
        }
    }
}
