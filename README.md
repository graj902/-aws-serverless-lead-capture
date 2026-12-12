# AWS Serverless Lead Capture — Ebook Landing Page

A learning/demo project that combines a static ebook landing page with a serverless lead-capture API. The form sends an email notification through Amazon SES and persists the submitted lead in Amazon DynamoDB.

> The form does **not** deliver or download an ebook. It is a lead-capture demo: submitting the form records the details and sends a notification email.

## Public repository privacy

Do not publish AWS credentials, private keys, real lead submissions, or personal customer data. The repository contains source code and configuration references only. Replace any real SES sender or recipient addresses with `YOURVERIFIEDSES_EMAIL@example.com` before sharing examples.

## Implementation documentation

- [Architecture diagram and request flows](docs/architecture.md)
- [Sanitized Lambda implementation](lambda/index.mjs)
- [Lambda runtime, environment variables, IAM, and testing guide](lambda/README.md)

## Architecture summary

- A browser loads the static website through Amazon CloudFront.
- CloudFront serves website assets from an Amazon S3 bucket.
- Route 53 provides DNS for the apex A-alias and `www` CNAME; domain registration remains with Hostinger.
- An AWS Certificate Manager (ACM) certificate in `us-east-1` secures the CloudFront distribution.
- The browser submits `name` and `email` JSON directly to a Regional API Gateway REST API in `ap-southeast-2`.
- The API Gateway `dev` stage exposes `POST /contact`.
- API Gateway invokes the Lambda function `epicreads_contactus` in `ap-southeast-2`.
- Lambda persists the lead in DynamoDB and sends a notification through SES.
- Lambda execution logs are sent to Amazon CloudWatch Logs under the function's execution IAM role.

See [docs/architecture.md](docs/architecture.md) for the Mermaid diagram and request flow.

## Request flow

1. The visitor opens the website through the Route 53 DNS name and CloudFront.
2. CloudFront retrieves static files from S3.
3. The visitor completes the name and email fields and submits the form.
4. Browser JavaScript prevents normal form navigation, trims the values, disables the submit button, and sends `POST` JSON to the API Gateway endpoint:

   ```text
   https://tnhwx2zt28.execute-api.ap-southeast-2.amazonaws.com/dev/contact
   ```

5. API Gateway routes the request to `epicreads_contactus`.
6. Lambda writes a lead record to the `contact_messages` DynamoDB table and sends an SES notification.
7. A successful response is acknowledged in the browser with:

   ```text
   Thanks! Your details have been submitted.
   ```

   The browser then resets the form.
8. A failed HTTP response or fetch error shows:

   ```text
   Submission failed. Please try again.
   ```

   The browser leaves the entered values in place and re-enables the submit button.

## AWS resources

| Component | Configuration |
| --- | --- |
| Static website | S3 + CloudFront |
| DNS | Amazon Route 53 apex A-alias and `www` CNAME; domain registration remains with Hostinger |
| CloudFront TLS certificate | AWS Certificate Manager (ACM), `us-east-1` |
| API | Regional REST API Gateway, `ap-southeast-2` |
| API stage and route | `dev`, `POST /contact` |
| Compute | Lambda `epicreads_contactus`, `ap-southeast-2` |
| Email | Amazon SES notification sending |
| Database | DynamoDB table `contact_messages` |
| DynamoDB partition key | `id`, String (`S`) |
| DynamoDB billing | `PAY_PER_REQUEST` / on-demand |
| Logging | Amazon CloudWatch Logs |
| Permissions | Lambda execution IAM role |

## Tests performed

Use the following test categories only where they can be re-created safely:

- **Website delivery:** loaded the static page through the public CloudFront/Route 53 names and confirmed page assets were returned.
- **Success submission:** entered test values that are not real customer data and submitted the form; confirmed a success alert, form reset, and endpoint success response.
- **Failure handling:** verified the browser displays `Submission failed. Please try again.` and preserves field values when the request fails.
- **Repeated submission:** confirmed the submit button is disabled while the request is in progress.
- **Data persistence:** confirmed Lambda wrote a record to `contact_messages` in DynamoDB.
- **Notification:** confirmed SES sent the notification to the configured verified recipient during setup.
- **Logging:** reviewed Lambda execution logs in CloudWatch after test requests.

No real customer submissions or personal test data should be stored in this repository. Exact AWS console output, lead values, recipient addresses, and credentials are intentionally omitted.

## Local setup

The project is a static HTML/CSS/JavaScript website and does not require a package manager or build step.

1. Clone the repository.
2. Open `index.html` directly in a browser or serve the folder with a local static server.
3. Replace the API URL only if deploying a separate API Gateway endpoint.
4. Use test-only names and email addresses such as `Test User` and `test@example.com`.

Example local server:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Deployment and operations

### Website

- Upload static files to the S3 website origin without public bucket-level hosting if CloudFront is the intended public entry point.
- Update the CloudFront distribution when content or origin configuration changes.
- Route 53 DNS is kept for the domain; DNS registration remains at Hostinger.
- Renew or replace certificate configuration through ACM. The certificate used by CloudFront must remain in `us-east-1`.

No deployment command or AWS resource change is included in this repository.

### API and Lambda

- API Gateway `dev` stage routes `POST /contact` to `epicreads_contactus`.
- Lambda uses its execution role to access DynamoDB, SES, and CloudWatch Logs.
- The handler validates required fields and returns API Gateway proxy responses with CORS headers.
- The implementation and environment/IAM details are documented in [lambda/README.md](lambda/README.md).
- Review CloudWatch Logs for Lambda failures; do not log names, email addresses, request bodies, credentials, or lead data.

### Data operations

- DynamoDB table: `contact_messages`
- Partition key: `id` (`String`)
- Billing: `PAY_PER_REQUEST`
- Before deleting test records or tables, verify the AWS account, region, and resource ownership. This repository provides no destructive scripts.

## Security limitations

This repository does not claim protections that were not configured and verified. At minimum, a public demo of this pattern should consider:

- API abuse protection and rate limiting
- Bot/CAPTCHA protection
- Request validation and payload size limits
- CORS configuration appropriate to the actual site origin
- Protection against SES abuse and unexpected Lambda invocation volume
- DynamoDB record retention and privacy controls
- Logging redaction and least-privilege IAM review
- SES sandbox/domain restrictions and verified sender configuration
- PII minimization and deletion procedures
- Monitoring and alerting for failures or unusual traffic

Do not add AWS credentials to source control or browser JavaScript. This project does not need AWS credentials in the frontend.

## Cost considerations

For a low-volume demo:

- S3 charges for storage and requests.
- CloudFront charges for data transfer and requests.
- Route 53 charges for hosted zones and DNS queries where applicable.
- API Gateway charges for REST API requests.
- Lambda charges for requests and duration within the account's free-tier/paid limits.
- DynamoDB on-demand charges for write/read requests and any stored data.
- SES charges for outbound email and applies provider/account restrictions.
- CloudWatch Logs charges for ingestion and retained log data.
- ACM certificates used with CloudFront do not normally have a separate public-certificate renewal charge, but related AWS usage should still be reviewed.

Costs vary by account, region, traffic, and AWS pricing. Set billing alerts and service quotas for real use.

## Repository structure

```text
index.html
css/
fonts/
images/
js/
docs/architecture.md
lambda/index.mjs
lambda/README.md
README.md
.gitignore
```

## Template attribution

The static site is based on the TemplateMo ebook landing template. Template licensing and attribution requirements should be reviewed before redistribution.
