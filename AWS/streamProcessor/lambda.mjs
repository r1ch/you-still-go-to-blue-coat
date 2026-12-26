// The AWS SDK v3 comes with the Lambda Node.js runtime
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm'
import { createHandler } from './app.mjs'

const { TABLE, GITHUB_REPO, GITHUB_TOKEN_PARAMETER } = process.env
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))
const ssm = new SSMClient({})

const latestUpTo = async identifier => (await db.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'recordType = :type AND identifier <= :identifier',
    ExpressionAttributeValues: { ':type': 'ATTENDEE', ':identifier': identifier },
    ScanIndexForward: false,
    Limit: 2
}))).Items

const update = (name, expression) => db.send(new UpdateCommand({
    TableName: TABLE,
    Key: { recordType: 'ATTENDANCE', identifier: name },
    ...expression
}))

const setIf = (name, field, comparison, stint) => update(name, {
    UpdateExpression: 'SET #field = :stint',
    ConditionExpression: `attribute_not_exists(#field) OR #field ${comparison} :stint`,
    ExpressionAttributeNames: { '#field': field },
    ExpressionAttributeValues: { ':stint': stint }
}).catch(error => {
    if (error.name !== 'ConditionalCheckFailedException') throw error
})

// The total goes last: the other two are safe to repeat if the stream retries
const recordStint = async (name, stint) => {
    await setIf(name, 'longest', '<', stint)
    await setIf(name, 'shortest', '>', stint)
    await update(name, {
        UpdateExpression: 'ADD #record :stint',
        ExpressionAttributeNames: { '#record': 'record' },
        ExpressionAttributeValues: { ':stint': stint }
    })
}

const dispatch = async type => {
    const { Parameter } = await ssm.send(new GetParameterCommand({ Name: GITHUB_TOKEN_PARAMETER, WithDecryption: true }))
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/dispatches`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${Parameter.Value.trim()}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'you-still-go-to-blue-coat'
        },
        body: JSON.stringify({ event_type: type }),
        signal: AbortSignal.timeout(10_000)
    })
    return response.status
}

export const handler = createHandler({ latestUpTo, recordStint, dispatch })
