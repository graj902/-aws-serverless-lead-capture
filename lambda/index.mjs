import { randomUUID } from 'node:crypto';
import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';

const projectRegion = 'ap-southeast-2';
const tableName = process.env.TABLENAME || 'contact_messages';
const sesRegion = process.env.SESREGION || projectRegion;

const dynamoClient = new DynamoDBClient({ region: projectRegion });
const sesClient = new SESClient({ region: sesRegion });

const corsHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST,OPTIONS'
};

function proxyResponse(statusCode, body) {
    return {
        statusCode,
        headers: corsHeaders,
        body: JSON.stringify(body)
    };
}

function readRequestBody(event) {
    // API Gateway proxy events place JSON in event.body.
    // Direct Lambda test events may instead provide name and email at the top level.
    if (event.body !== undefined && event.body !== null) {
        if (typeof event.body === 'string') {
            return event.body ? JSON.parse(event.body) : {};
        }
        return event.body;
    }

    return {
        name: event.name,
        email: event.email
    };
}

function isEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export const handler = async (event = {}) => {
    const httpMethod = event.requestContext?.http?.method || event.httpMethod;

    // Support a CORS preflight if API Gateway is configured to forward OPTIONS.
    if (httpMethod === 'OPTIONS') {
        return proxyResponse(204, {});
    }

    let body;

    try {
        body = readRequestBody(event);
    } catch (error) {
        return proxyResponse(400, { message: 'Invalid JSON request body' });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';

    if (!name || !email) {
        return proxyResponse(400, { message: 'Name and email are required' });
    }

    if (!isEmail(email)) {
        return proxyResponse(400, { message: 'A valid email address is required' });
    }

    const id = randomUUID();
    const timestamp = new Date().toISOString();

    try {
        // IAM: dynamodb:PutItem on only the contact_messages table ARN.
        await dynamoClient.send(new PutItemCommand({
            TableName: tableName,
            Item: {
                id: { S: id },
                name: { S: name },
                email: { S: email },
                timestamp: { S: timestamp }
            }
        }));
    } catch (error) {
        // Do not log submitted personal data or AWS credentials.
        console.error('DynamoDB PutItem failed');
        return proxyResponse(500, { message: 'Unable to save submission' });
    }

    const sender = process.env.SESSENDER;
    const recipient = process.env.SESRECIPIENT;

    if (!sender || !recipient) {
        // Partial failure: the lead was saved, but notification configuration is missing.
        console.error('SES configuration is incomplete');
        return proxyResponse(502, { message: 'Submission saved but notification could not be sent' });
    }

    try {
        // IAM: ses:SendEmail on the configured sender and recipient identities.
        // SES sandbox, verified identities, and region restrictions remain deployment concerns.
        await sesClient.send(new SendEmailCommand({
            Source: sender,
            Destination: { ToAddresses: [recipient] },
            Message: {
                Subject: { Data: 'New contact form submission' },
                Body: {
                    Text: {
                        Data: `A new lead was submitted at ${timestamp}.\nLead ID: ${id}`
                    }
                }
            }
        }));
    } catch (error) {
        // Partial failure: DynamoDB persistence succeeded, but SES notification failed.
        // Do not log the name or email address.
        console.error('SES SendEmail failed');
        return proxyResponse(502, { message: 'Submission saved but notification could not be sent' });
    }

    return proxyResponse(200, {
        message: 'Submission received',
        id
    });
};
