// The AWS SDK v3 comes with the Lambda Node.js runtime
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import { createVerifier } from './auth.mjs'
import { createHandler } from './app.mjs'

const { TABLE, GOOGLE_CLIENT_ID, GOOGLE_DOMAIN } = process.env
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))

// Newest / largest first
const query = async ({ recordType, index, limit }) => (await db.send(new QueryCommand({
    TableName: TABLE,
    IndexName: index,
    KeyConditionExpression: 'recordType = :type',
    ExpressionAttributeValues: { ':type': recordType },
    ScanIndexForward: false,
    Limit: limit
}))).Items

const put = Item => db.send(new PutCommand({ TableName: TABLE, Item }))

export const handler = createHandler({
    query,
    put,
    verifyToken: createVerifier({ clientId: GOOGLE_CLIENT_ID, domain: GOOGLE_DOMAIN })
})
