# Lambda implementation

This directory contains `index.mjs`, the `epicreads_contactus` Lambda handler used by the `POST /contact` API route.

The function validates a name and email, writes a lead to DynamoDB, and sends a notification email through Amazon SES. It is a learning/demo implementation and does not deliver an ebook.

## Runtime and SDK packages

- Use a Node.js runtime that supports ES modules, preferably Node.js 20 or 22.
- This implementation imports AWS SDK for JavaScript v3:
  - `@aws-sdk/client-dynamodb`
  - `@aws-sdk/client-ses`
- Package an ES module deployment with `index.mjs` at the archive root.

Newer Node.js runtimes do not guarantee application dependencies beyond the runtime. If the selected Lambda runtime does not include these SDK modules, package them as Lambda dependencies.

Example local dependency setup:

```bash
cd lambda
npm init -y
npm install @aws-sdk/client-dynamodb@3 @aws-sdk/client-ses@3
zip -r function.zip index.mjs node_modules package.json package-lock.json
```

The ZIP package can be uploaded manually as a deployment artifact, but this repository does not include deployment commands or credentials. `npm init` and `npm install` are local-only setup steps.

## Environment variables

| Variable | Purpose | Example placeholder |
| --- | --- | --- |
| `TABLENAME` | DynamoDB table name | `contact_messages` |
| `SESREGION` | AWS region used by the SES client | `ap-southeast-2` |
| `SESSENDER` | Verified SES sender identity | `YOURVERIFIEDSES_SENDER@example.com` |
| `SESRECIPIENT` | Notification recipient identity | `YOURVERIFIEDSES_RECIPIENT@example.com` |

The code defaults `TABLENAME` to `contact_messages`, `SESREGION` to `ap-southeast-2`, and the DynamoDB/SES project region to `ap-southeast-2`. The sender and recipient variables have no default and must be configured.

For SES, use only addresses or domains that are valid in your AWS SES configuration. Do not put real personal addresses or credentials in source control.

## IAM execution role

The Lambda execution role needs least-privilege permissions for the actions used by this implementation.

### DynamoDB

- Action: `dynamodb:PutItem`
- Resource: ARN of only the `contact_messages` table
- Example scope form: `arn:aws:dynamodb:ap-southeast-2:<ACCOUNT_ID>:table/contact_messages`

No account ID or credential is stored in this repository.

### SES

- Action: `ses:SendEmail`
- Resource: the SES sender and recipient identities as permitted by the AWS account configuration
- SES identity policies or ARN scopes vary with verification and supported SES resource patterns; do not use a wildcard resource unless it is deliberately reviewed.

### CloudWatch Logs

The execution role must permit the Lambda service to create and write its log group and log stream:

- `logs:CreateLogGroup`
- `logs:CreateLogStream`
- `logs:PutLogEvents`

A standard resource scope for log streams is:

```text
arn:aws:logs:ap-southeast-2:<ACCOUNT_ID>:log-group:/aws/lambda/epicreads_contactus:*
```

The handler does not log submitted names or email addresses.

## Partial-failure behavior

- If DynamoDB `PutItem` fails, the function returns HTTP 500.
- If DynamoDB succeeds but a required SES configuration value is missing or `SendEmail` fails, the function returns HTTP 502 because the lead may already exist while notification delivery is incomplete.
- If both operations succeed, the function returns HTTP 200.
- Validation failures return HTTP 400.

This makes the DynamoDB write and SES notification an intentionally partial-failure workflow: notification is not an atomic transaction with lead persistence.

## Safe testing

Use placeholder data only:

```json
{
  "name": "Test User",
  "email": "test@example.com"
}
```

### Direct Lambda test event

A direct test event can use the top-level fields:

```json
{
  "name": "Test User",
  "email": "test@example.com"
}
```

The handler also accepts an API Gateway proxy event with a JSON `body` string:

```json
{
  "httpMethod": "POST",
  "body": "{\"name\":\"Test User\",\"email\":\"test@example.com\"}"
}
```

Do not use real names, email addresses, or lead submissions for testing or in committed test fixtures.

SES will only send when the configured sender and recipient identities are valid and permitted for the AWS account and region. DynamoDB test writes create real records, so use disposable test environments or clean up test records according to approved operations procedures.
