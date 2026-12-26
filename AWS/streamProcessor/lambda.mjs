// The AWS SDK v3 comes with the Lambda Node.js runtime
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { createHandler } from './app.mjs'

const { TABLE } = process.env
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))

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

export const handler = createHandler({ latestUpTo, recordStint })
