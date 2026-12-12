# Hands-on Implementation Guide

This guide recreates the Project 1 learning/demo implementation in a learner's own AWS account. The repository provides the static website and a sanitized Lambda handler; the AWS resources, DNS records, certificates, IAM policies, and API endpoint are created by the learner.

Use the repository URL and placeholder values in this guide rather than any account-specific values. This guide does not contain credentials or deployment instructions for this author's deployed resources.

Related documentation:

- [Architecture diagram](architecture.md)
- [Project README](../README.md)
- [Lambda source](../lambda/index.mjs)
- [Lambda runtime and IAM details](../lambda/README.md)

## 1. Project overview and architecture

The project has two intentionally separate paths:

### Website-delivery path

1. A browser requests the site through DNS.
2. CloudFront receives the request over HTTPS.
3. CloudFront obtains the static files from an S3 bucket origin.
4. Route 53 and an optional custom domain may provide DNS to CloudFront.

### Form-submission path

1. The browser submits `name` and `email` to a Regional REST API Gateway API.
2. `POST /contact` invokes Lambda function `epicreads_contactus`.
3. Lambda generates a UUID and timestamp, validates the fields, and writes an item to DynamoDB table `contact_messages`.
4. Lambda sends an SES notification email to the configured recipient.
5. Lambda logs operational errors to CloudWatch Logs through its execution role.

This is a learning/demo project. The form stores lead information and sends an email notification; it does not deliver or download an ebook.

## 2. Prerequisites and safety

Before starting, gather:

- An AWS account owned or authorized for the learner to use.
- Git.
- AWS CLI v2.
- A modern browser.
- An email address that can be verified in Amazon SES and receive test notifications.
- An email address or domain that can be configured as an SES sender when the account and region support it.
- Optional: a domain name and access to its DNS provider or Route 53 configuration.

Verify installations:

```bash
aws --version
git --version
node --version
```

AWS resources may generate charges. Review current service pricing before creating resources:

- [Amazon S3 pricing](https://aws.amazon.com/s3/pricing/)
- [Amazon CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/)
- [Amazon Route 53 pricing](https://aws.amazon.com/route53/pricing/)
- [Amazon API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/)
- [AWS Lambda pricing](https://aws.amazon.com/lambda/pricing/)
- [Amazon DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/)
- [Amazon SES pricing](https://aws.amazon.com/ses/pricing/)
- [Amazon CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)
- [AWS billing alerts](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/billing-alarms.html)

Safety rules:

- Never put access keys, secret keys, session tokens, private keys, account passwords, or real lead data in Git.
- Never put AWS credentials in `index.html`, Lambda source, environment-variable examples, or committed test events.
- Never ask another person to paste credentials into chat or source files.
- Use test-only values such as `Test User` and `test@example.com`.
- Use your own AWS account, profile, domains, verified identities, table ARN, and API endpoint.
- Configure billing alerts and stop resource creation if unexpected charges appear.

## 3. Clone and inspect the repository

Clone your own copy of the public repository:

```bash
git clone https://github.com/graj902/-aws-serverless-lead-capture.git
cd -aws-serverless-lead-capture
```

If you already have the repository locally, navigate to it and confirm the files:

```bash
cd /path/to/-aws-serverless-lead-capture
find . -maxdepth 2 -type f -not -path './.git/*' | sort
```

Important repository areas:

- `index.html`: static page and browser submit handler.
- `css/`: Bootstrap and template styles.
- `js/`: Bootstrap, jQuery, scrolling, sticky navigation, and template scripts.
- `fonts/` and `images/`: static website assets.
- `lambda/index.mjs`: Lambda ES-module implementation.
- `lambda/README.md`: Lambda-specific dependencies, environment variables, and IAM notes.
- `docs/architecture.md`: AWS service diagram and flow explanation.
- `.gitignore`: excludes common credentials, environment files, private keys, caches, and editor/OS files.

Before changes, verify Git state:

```bash
git status --short --branch
```

## 4. Choose and consistently use regions

Use these rules:

| Resource | Region |
| --- | --- |
| Lambda | `ap-southeast-2` |
| API Gateway Regional REST API | `ap-southeast-2` |
| DynamoDB table | `ap-southeast-2` |
| SES identities and SES client | `ap-southeast-2` |
| ACM certificate attached to CloudFront | `us-east-1` |
| CloudFront distribution | Global AWS service |
| S3 bucket | Learner-selected region; application resources do not have to be in `us-east-1` |

AWS CLI commands for application resources should include:

```bash
--region ap-southeast-2
--profile YOUR_NAMED_PROFILE
```

The named profile placeholder is a local AWS CLI profile name; it is not an AWS credential to commit.

Confirm the active identity and region without displaying secrets:

```bash
aws sts get-caller-identity --profile YOUR_NAMED_PROFILE
aws configure get region --profile YOUR_NAMED_PROFILE
```

Do not assume all resources must be in `us-east-1`. Only the CloudFront certificate is required there.

## 5. Static website hosting and delivery

### 5.1 Create or choose an S3 bucket

Use an account-unique bucket name:

```text
YOUR-GLOBALLY-UNIQUE-WEBSITE-BUCKET
```

In the S3 console:

1. Open **S3** and choose **Create bucket**.
2. Enter a globally unique bucket name.
3. Choose a region.
4. Review the public-access settings. The repository does not confirm whether the original bucket is private or what origin-access mechanism it used, so do not assume a preconfigured security design.
5. Create the bucket.

For a CloudFront-origin design, follow the AWS console recommendations for the chosen origin and access configuration. Verify the resulting behavior rather than claiming an unverified setup such as origin access control.

### 5.2 Upload website files

Upload the repository's static files to the bucket:

```bash
aws s3 sync . s3://YOUR-GLOBALLY-UNIQUE-WEBSITE-BUCKET/ \
  --exclude '.git/*' \
  --exclude 'docs/*' \
  --exclude 'lambda/*' \
  --exclude '.gitignore' \
  --profile YOUR_NAMED_PROFILE \
  --region YOUR_BUCKET_REGION
```

This example uploads `index.html`, `css/`, `js/`, `fonts/`, and `images/`. Decide whether the bucket should receive documentation and Lambda folders; they do not need to be the public website content.

To upload only changed files, use:

```bash
aws s3 cp index.html s3://YOUR-GLOBALLY-UNIQUE-WEBSITE-BUCKET/index.html \
  --profile YOUR_NAMED_PROFILE \
  --region YOUR_BUCKET_REGION
```

Review the uploaded object list:

```bash
aws s3 ls s3://YOUR-GLOBALLY-UNIQUE-WEBSITE-BUCKET/ --recursive \
  --profile YOUR_NAMED_PROFILE \
  --region YOUR_BUCKET_REGION
```

### 5.3 Configure CloudFront

In the CloudFront console:

1. Create a distribution.
2. Set the S3 bucket as the origin.
3. Select an origin connection method appropriate to the bucket's verified access configuration.
4. Set default behavior to redirect HTTP to HTTPS if desired and supported by the selected setup.
5. Set the default root object to `index.html`.
6. Create the distribution and wait for the status to become `Deployed`.

CloudFront caches responses. Before testing, use a placeholder distribution ID:

```bash
aws cloudfront create-invalidation \
  --distribution-id YOUR_DISTRIBUTION_ID \
  --paths '/*' \
  --profile YOUR_NAMED_PROFILE
```

Verify:

```bash
aws cloudfront get-distribution \
  --id YOUR_DISTRIBUTION_ID \
  --query 'Distribution.{Status:Status,DomainName:DomainName,Enabled:DistributionConfig.Enabled}' \
  --profile YOUR_NAMED_PROFILE
```

Open the distribution domain name, for example a placeholder CloudFront host, in a browser:

```text
https://YOUR-CLOUDFRONT-DISTRIBUTION-DOMAIN.cloudfront.net
```

Do not copy a live endpoint from someone else's account.

### 5.4 HTTPS and custom DNS are separate steps

For HTTPS with a custom domain:

1. Request or import an ACM certificate in `us-east-1`.
2. Add the apex domain and `www` names needed for your configuration.
3. Validate domain ownership according to the DNS method shown by ACM.
4. Attach the issued certificate to CloudFront alternate domain names.

This repository does not verify which custom domain, certificate ARN, S3 access policy, or DNS setup the original deployment used.

Optional Route 53 setup:

- An apex hostname commonly uses an A or AAAA alias to CloudFront.
- A `www` hostname commonly uses a CNAME or appropriate CloudFront alias configuration.
- Root and `www` names may both serve content. The repository does not verify a redirect between them.
- Domain registration and DNS provider setup vary. Hostinger may remain the registrar/delegation point, while Route 53 may host the DNS records.

Before changing DNS, verify nameservers and delegation with the domain owner. DNS propagation can take time.

## 6. SES setup

SES is regional in this project. Complete this setup in `ap-southeast-2`.

Console navigation:

1. Open **Amazon SES**.
2. Choose **Verified identities**.
3. Verify a sender identity for a controlled email address or domain.
4. Verify the recipient address used for test notification delivery if the account is still in sandbox mode.

Command examples should not expose real addresses in committed scripts. Conceptual placeholders:

```text
SESSENDER=YOURVERIFIEDSES_SENDER@example.com
SESRECIPIENT=YOURVERIFIEDSES_RECIPIENT@example.com
```

AWS CLI may be used to verify identities, but interactively verify ownership through SES's confirmation process:

```bash
aws ses verify-email-identity \
  --email-address YOURVERIFIEDSES_RECIPIENT@example.com \
  --region ap-southeast-2 \
  --profile YOUR_NAMED_PROFILE
```

The same process may be used for a sender identity. Receive and approve the verification emails.

In SES sandbox, sending may be restricted to verified identities and the account may have sending limits. To send from an account outside the sandbox rules, submit a production-access request and wait for approval. Do not assume sandbox approval is automatic.

Verify identity status:

```bash
aws ses get-account-sending-enabled \
  --region ap-southeast-2 \
  --profile YOUR_NAMED_PROFILE

aws ses get-identity-verification-attributes \
  --identities YOURVERIFIEDSES_SENDER@example.com YOURVERIFIEDSES_RECIPIENT@example.com \
  --region ap-southeast-2 \
  --profile YOUR_NAMED_PROFILE
```

## 7. IAM role and permissions

Lambda needs an execution role that AWS can assume. Attach only the permissions required by `lambda/index.mjs` and normal Lambda logging.

### CloudWatch Logs

Create an execution-role policy that grants, at minimum:

- `logs:CreateLogGroup`
- `logs:CreateLogStream`
- `logs:PutLogEvents`

Scope log resources when possible:

```text
arn:aws:logs:ap-southeast-2:<YOUR_ACCOUNT_ID>:log-group:/aws/lambda/epicreads_contactus:*
```

`<YOUR_ACCOUNT_ID>` is a placeholder and must be replaced by the learner. Do not add the real account ID to Git.

### DynamoDB PutItem

Allow only:

```json
{
  "Effect": "Allow",
  "Action": "dynamodb:PutItem",
  "Resource": "arn:aws:dynamodb:ap-southeast-2:<YOUR_ACCOUNT_ID>:table/contact_messages"
}
```

If a learner names the table differently, replace `contact_messages` consistently and set `TABLENAME` to that name.

### SES SendEmail

Allow `ses:SendEmail` and scope it to the learner's identities according to the SES configuration. A placeholder resource view is:

```text
arn:aws:ses:ap-southeast-2:<YOUR_ACCOUNT_ID>:identity/YOURVERIFIEDSES_SENDER@example.com
```

SES recipient and source policy requirements vary. A public demo should start with a narrow, reviewed policy and avoid unrelated wildcard permissions.

### Execution-role trust

The role trust policy must allow the Lambda service principal:

```text
lambda.amazonaws.com
```

Do not place AWS credentials in the IAM policy or in the Lambda environment variables.

## 8. DynamoDB

Create `contact_messages` in `ap-southeast-2` with:

- Partition key: `id`
- Key type: String
- Billing: On-demand/PAY_PER_REQUEST

AWS CLI example:

```bash
aws dynamodb create-table \
  --table-name contact_messages \
  --attribute-definitions AttributeName=id,AttributeType=S \
  --key-schema AttributeName=id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region ap-southeast-2 \
  --profile YOUR_NAMED_PROFILE
```

Wait until the table is ACTIVE:

```bash
aws dynamodb describe-table \
  --table-name contact_messages \
  --query 'Table.{Status:TableStatus,Billing:BillingModeSummary.BillingMode}' \
  --region ap-southeast-2 \
  --profile YOUR_NAMED_PROFILE
```

Expected status:

```text
Status=ACTIVE
Billing=PAY_PER_REQUEST
```

Console alternative:

1. Open **DynamoDB** in `ap-southeast-2`.
2. Choose **Tables** → **Create table**.
3. Set **Table name** to `contact_messages` or a learner-selected name.
4. Set partition key `id` to String.
5. Select **On-demand**.
6. Create the table and wait for **Active**.

Do not include real lead records in test commands or in Git.

## 9. Lambda

### 9.1 Check runtime compatibility

Before creating the function:

1. Open **Lambda** in `ap-southeast-2`.
2. Create or edit a function.
3. Check the Node.js runtimes offered in the current AWS console.
4. Use a runtime that supports ES modules and the AWS SDK imports in `lambda/index.mjs`.

Do not assume Node.js 20 or 22 remains supported in the future; select the runtime currently offered by AWS.

Package `index.mjs` so it is the ES-module entry file in the deployment archive. For ZIP packaging, the code and dependencies should be at the archive root or in the normal Lambda module locations.

### 9.2 Package dependencies if needed

On a local machine:

```bash
cd lambda
npm init -y
npm install @aws-sdk/client-dynamodb@3 @aws-sdk/client-ses@3
zip -r function.zip index.mjs node_modules package.json package-lock.json
```

This is only for runtimes or deployment methods that need the SDK dependencies included. Do not commit `node_modules`, `package-lock.json`, or generated ZIP files unless they are intentionally needed and reviewed. The repository's `.gitignore` is suitable to exclude dependencies and build outputs, but verify it before committing future changes.

### 9.3 Create and configure the function

Console steps:

1. Open **Lambda** → **Create function**.
2. Author from scratch.
3. Name the function `epicreads_contactus` or a learner-selected name.
4. Choose the runtime that supports the code.
5. Attach the IAM execution role created in the earlier step.
6. Upload `index.mjs` or `function.zip`.
7. Set handler details only as required by the console and packaged entry-point format.

Configure these environment variables exactly as the source expects:

| Name | Learner value |
| --- | --- |
| `TABLENAME` | `contact_messages` or your chosen table |
| `SESREGION` | `ap-southeast-2` |
| `SESSENDER` | `YOURVERIFIEDSES_SENDER@example.com` |
| `SESRECIPIENT` | `YOURVERIFIEDSES_RECIPIENT@example.com` |

Do not place the verified address into source files. Configure it in the Lambda console or approved infrastructure configuration.

### 9.4 Safe direct test

Use this test event:

```json
{
  "name": "Test User",
  "email": "test@example.com"
}
```

Expected outcomes:

- Direct Lambda test receives HTTP 200 when DynamoDB and SES both succeed.
- Validation tests receive HTTP 400.
- DynamoDB failure receives HTTP 500.
- Missing SES configuration or SES failure receives HTTP 502 because the lead may already have been persisted.

Do not log or commit a real submitted name or email. Check CloudWatch Logs only for generic operational messages and request IDs, not personal payloads.

## 10. API Gateway

### 10.1 Create a Regional REST API

In `ap-southeast-2`:

1. Open **API Gateway**.
2. Choose **Create API** → **REST API** → **New API**.
3. Choose **Regional** endpoint type.
4. Name it with a learner-selected project name.

### 10.2 Create POST /contact

1. Create resource `/contact`.
2. Create method `POST`.
3. Choose **Lambda Function** proxy integration.
4. Enter the learner's Lambda function name.
5. Grant API Gateway permission to invoke it if the console asks.

A Lambda proxy integration passes the HTTP body and request metadata to `handler(event)`.

The source supports:

- API Gateway proxy event bodies.
- Direct test events with top-level `name` and `email` fields.

### 10.3 CORS

For development, the handler includes permissive CORS response headers. For production, configure CORS for the learner's actual website origin rather than relying on `*`.

If browser requests are cross-origin:

1. Enable `OPTIONS /contact`.
2. Configure `Access-Control-Allow-Origin` for the exact website origin.
3. Allow `Content-Type` in `Access-Control-Allow-Headers`.
4. Allow `POST` and `OPTIONS` in `Access-Control-Allow-Methods`.
5. Redeploy the stage after CORS changes.

CORS is a browser-enforcement mechanism, not authentication or authorization. A public API still needs request validation, throttling, abuse controls, and monitoring.

### 10.4 Deploy the stage

Deploy the API to a stage named by the learner, for example `dev`, and copy the generated invoke URL. It will have a shape like:

```text
https://YOUR_API_ID.execute-api.ap-southeast-2.amazonaws.com/dev
```

The full contact endpoint is:

```text
https://YOUR_API_ID.execute-api.ap-southeast-2.amazonaws.com/dev/contact
```

This repository deliberately does not include a live endpoint.

### 10.5 Test with curl

Use the placeholder endpoint and test-only values:

```bash
curl --request POST \
  --header 'Content-Type: application/json' \
  --data '{"name":"Test User","email":"test@example.com"}' \
  'https://YOUR_API_ID.execute-api.ap-southeast-2.amazonaws.com/dev/contact'
```

A successful response may look like:

```json
{
  "message": "Submission received",
  "id": "LEARNER-GENERATED-UUID"
}
```

Do not publish response bodies containing real lead IDs or personal data.

Check an invalid request:

```bash
curl --request POST \
  --header 'Content-Type: application/json' \
  --data '{"name":"","email":""}' \
  'https://YOUR_API_ID.execute-api.ap-southeast-2.amazonaws.com/dev/contact'
```

Expected status: HTTP 400.

## 11. Connect and deploy the frontend

### 11.1 Configure the API URL

In `index.html`, the submit handler currently contains a JavaScript `fetch` call. Replace that project-specific endpoint in your clone with the learner's own full API Gateway URL:

```javascript
const endpoint = 'https://YOUR_API_ID.execute-api.ap-southeast-2.amazonaws.com/dev/contact';
```

Keep the following behavior:

- `event.preventDefault()` prevents normal navigation.
- Name and email values are trimmed.
- The submit button is disabled during the request.
- The form resets only after `response.ok`.
- Failure keeps the values and re-enables the button.

Do not add AWS credentials to browser JavaScript.

Never commit the endpoint if your organization's policy requires it to remain private, and never commit real email addresses or lead data. Public API endpoint URLs are not AWS credentials, but the learner may still prefer infrastructure configuration and deployment-specific notes.

### 11.2 Upload changed frontend files

Upload `index.html` and any changed assets:

```bash
aws s3 cp index.html s3://YOUR-GLOBALLY-UNIQUE-WEBSITE-BUCKET/index.html \
  --profile YOUR_NAMED_PROFILE \
  --region YOUR_BUCKET_REGION

aws s3 sync css/ s3://YOUR-GLOBALLY-UNIQUE-WEBSITE-BUCKET/css/ \
  --profile YOUR_NAMED_PROFILE \
  --region YOUR_BUCKET_REGION

aws s3 sync js/ s3://YOUR-GLOBALLY-UNIQUE-WEBSITE-BUCKET/js/ \
  --profile YOUR_NAMED_PROFILE \
  --region YOUR_BUCKET_REGION
```

Invalidate CloudFront:

```bash
aws cloudfront create-invalidation \
  --distribution-id YOUR_DISTRIBUTION_ID \
  --paths '/index.html' '/css/*' '/js/*' \
  --profile YOUR_NAMED_PROFILE
```

### 11.3 Browser verification

1. Open the CloudFront or custom-domain page.
2. Enter `Test User` and `test@example.com`.
3. Submit once and confirm the button disables while the request runs.
4. Confirm an HTTP success produces the success alert and resets the form.
5. Confirm a test DynamoDB item exists.
6. Confirm the SES notification arrives for the sandbox-eligible verified recipient.
7. Confirm CloudWatch Logs contain operational events but no submitted name or email.

List a learner's recent test items carefully; do not display real lead values publicly:

```bash
aws dynamodb scan \
  --table-name contact_messages \
  --select COUNT \
  --region ap-southeast-2 \
  --profile YOUR_NAMED_PROFILE
```

## 12. Troubleshooting

### Invalid credentials or profile

Symptom: `Unable to locate credentials`, expired-token errors, or access denied.

Checks:

```bash
aws sts get-caller-identity --profile YOUR_NAMED_PROFILE
aws configure list --profile YOUR_NAMED_PROFILE
```

Never share command output containing session credentials or secret values. Configure credentials through the AWS-supported local credential mechanism and rotate exposed credentials immediately.

### Wrong region

Symptom: table, function, API, or verified identity appears missing.

Check:

```bash
aws configure get region --profile YOUR_NAMED_PROFILE
```

Always include `--region ap-southeast-2` for DynamoDB, Lambda, API Gateway, and SES application resources.

### SES identity or sandbox problem

Symptom: `MessageRejected`, `Email address is not verified`, or sending limit errors.

Checks:

- Verify sender and recipient identities in `ap-southeast-2`.
- Confirm the SES account is not restricted to sandbox behavior.
- Confirm the sender identity can send to the intended recipient.
- Review SES sending limits and suppression lists.

Do not bypass verification or sandbox restrictions with real-account secrets.

### IAM AccessDenied

Symptom: DynamoDB or SES returns AccessDenied in Lambda logs.

Checks:

- Confirm the Lambda execution role is attached.
- Confirm `dynamodb:PutItem` resource matches the actual table ARN.
- Confirm `ses:SendEmail` is permitted for the learner's sender identity.
- Confirm `logs:CreateLogGroup`, `logs:CreateLogStream`, and `logs:PutLogEvents` are available.
- Inspect only generic Lambda errors and request IDs.

### Lambda runtime or module errors

Symptom: `Cannot find package '@aws-sdk/client-dynamodb'`, module export errors, or syntax errors.

Checks:

- Verify the deployed runtime supports ES modules.
- Confirm the AWS SDK packages are packaged if the runtime no longer provides them.
- Confirm `index.mjs` is at the expected deployment location.
- Run `node --check index.mjs` locally when Node.js is available.

### API Gateway stage and integration mistakes

Symptom: 404, stage 500, missing CORS headers, or method not found.

Checks:

- Confirm resource `/contact` and method `POST` exist.
- Confirm Lambda proxy integration is selected.
- Confirm the API is deployed after changes.
- Confirm the curl URL uses the generated invoke URL and stage name.
- Confirm Lambda permission was granted for API Gateway invocation.

### CORS or preflight problems

Symptom: browser reports CORS failure but curl succeeds.

Checks:

- Confirm an `OPTIONS` route or API Gateway CORS configuration exists.
- Confirm allowed origin matches the website origin exactly.
- Confirm `Content-Type` is allowed.
- Redeploy the stage.
- Remember that CORS does not authenticate API callers.

### Wrong DynamoDB table name

Symptom: Lambda receives `ResourceNotFoundException`.

Checks:

- Confirm `TABLENAME` equals the actual table name.
- Confirm the table is in `ap-southeast-2` and `ACTIVE`.
- Confirm IAM resource ARN matches the table.

### Lambda partial failure

Symptom: HTTP 502 after a DynamoDB item appears.

Checks:

- Confirm `SESSENDER` and `SESRECIPIENT` are configured.
- Confirm both identities are valid for SES.
- Confirm SES sandbox conditions.
- Check CloudWatch for a generic SES error category without personal payloads.

### Stale CloudFront cache

Symptom: browser continues to show old `index.html` or assets.

Checks:

- Confirm files were uploaded to the correct bucket and key paths.
- Confirm CloudFront points to the intended origin.
- Create an invalidation for `/index.html` and relevant asset paths.
- Wait for invalidation to complete.

## 13. Security, limitations, and production improvements

This is not a production-ready lead-management system.

Limitations and recommended improvements:

- The public API can be invoked by anyone and needs rate limiting or bot/abuse controls.
- CORS restricts browser origins but is not authentication.
- Input validation should include stronger size limits, sanitization, duplicate/spam controls, and robust error handling.
- DynamoDB and SES may store personal data. Define retention, deletion, access, and audit policies.
- Lambda should avoid logging names, email addresses, full request bodies, or tokens.
- IAM should remain least privilege and resource-specific.
- Set CloudWatch alarms and billing alerts for unusual activity or failures.
- SES should be configured according to identity, sandbox, and production requirements.
- Consider CAPTCHA or another abuse-control mechanism for public forms.
- Consider API request validation and WAF if production requirements call for one, but do not claim these services are part of the current implementation.
- DynamoDB and SES are separate operations, so partial failure is possible. A production design should choose and document a retry, dead-letter, idempotency, or reconciliation strategy.

## 14. Cleanup

Clean up resources only after confirming they are owned by your AWS account and are no longer needed.

Recommended order:

1. Stop test traffic and remove or disable the public form endpoint.
2. Delete API Gateway stage and REST API if no longer used.
3. Delete Lambda function and remove the associated Lambda execution role only if unused.
4. Delete CloudWatch log groups for test functions.
5. Delete or archive test DynamoDB items; then delete `contact_messages` if no other service depends on it.
6. Remove SES identities or verify they are no longer needed for other applications.
7. Delete CloudFront invalidations are complete; then disable and delete the distribution after confirming no other DNS or application depends on it.
8. Remove custom DNS records from Route 53 or the external DNS provider before deleting or changing the distribution.
9. Delete ACM certificates only after removing CloudFront references and confirming validation/DNS dependencies are no longer needed. ACM certificates attached to CloudFront cannot be removed while in use.
10. Empty and delete the S3 bucket only after confirming no active origin, backup, or website dependency remains.
11. Remove Route 53 hosted zones only after DNS delegation and DNS dependencies are resolved.

Before deletion:

- Verify the AWS account and region.
- Check CloudFront, DNS, API Gateway, Lambda, DynamoDB, SES, and IAM dependencies.
- Do not remove domain DNS or registrar access merely to test AWS cleanup.
- DNS registration renewal at an external registrar is separate from AWS Route 53 hosted-zone charges.

Billing stops only after billable resources are removed or disabled, and a hosted zone or DNS registration may continue to generate or renew charges according to the provider.

## Implementation checklist

Use this final checklist:

- [ ] AWS profile and `ap-southeast-2` application region verified.
- [ ] ACM certificate checked in `us-east-1`.
- [ ] S3 website origin configured and files uploaded.
- [ ] CloudFront distribution returns the static page over HTTPS.
- [ ] SES sender and recipient identities verified.
- [ ] DynamoDB `contact_messages` table is `ACTIVE`.
- [ ] Lambda execution role has only reviewed permissions.
- [ ] Lambda environment variables are configured.
- [ ] Safe Lambda test passes.
- [ ] Regional REST API exposes `POST /contact`.
- [ ] API is deployed to a stage and curl test passes.
- [ ] Frontend endpoint is changed to the learner's API invoke URL.
- [ ] Browser success and failure behavior verified.
- [ ] DynamoDB item and SES notification verified with test data.
- [ ] CloudWatch logs reviewed without personal payloads.
- [ ] Cleanup plan reviewed before resource deletion.
