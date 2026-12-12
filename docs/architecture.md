# Architecture

## System diagram

```mermaid
flowchart LR
    Browser[Browser]
    Hostinger[Hostinger domain registrar<br/>delegation point only]

    subgraph DNS[Amazon Route 53]
        RootA[apex A alias to CloudFront]
        WwwCNAME[www CNAME to CloudFront]
    end

    subgraph Delivery[Website delivery path]
        ACM[ACM certificate<br/>us-east-1]
        CF[CloudFront distribution]
        S3[(S3 bucket<br/>static website files)]
    end

    subgraph Submission[Form-submission path — ap-southeast-2]
        APIGW[Regional REST API Gateway<br/>dev stage<br/>POST /contact]
        Lambda[Lambda epicreads_contactus]
        DDB[(DynamoDB contact_messages<br/>id String partition key<br/>PAY_PER_REQUEST)]
        SES[Amazon SES notification]
        CW[CloudWatch Logs<br/>Lambda log group]
    end

    IAM[IAM Lambda execution role<br/>DynamoDB, SES, CloudWatch Logs policies]

    Hostinger -. domain delegation .-> RootA
    Hostinger -. domain delegation .-> WwwCNAME
    Browser -->|Resolve apex| RootA
    Browser -->|Resolve www| WwwCNAME
    RootA --> CF
    WwwCNAME --> CF
    ACM -->|HTTPS certificate attached| CF
    Browser -->|GET static files| CF
    CF -->|Origin retrieve| S3

    Browser -->|POST JSON name and email| APIGW
    APIGW -->|Invoke| Lambda
    Lambda -->|PutItem| DDB
    Lambda -->|SendEmail| SES
    Lambda -->|Execution logs| CW
    IAM -. grants required actions .-> Lambda
```

The diagram intentionally has separate website-delivery and form-submission paths.

## Website delivery flow

1. Hostinger remains the domain registrar and delegation point. DNS delegation records point the domain at Amazon Route 53.
2. Route 53 serves an apex A-alias and a `www` CNAME, both resolving to the CloudFront distribution.
3. ACM stores the HTTPS certificate in `us-east-1` and attaches it to the CloudFront distribution.
4. CloudFront serves the static HTML, CSS, JavaScript, fonts, and images from the S3 bucket.
5. The root and `www` hostnames currently serve the site. The repository does not verify or claim that one hostname redirects to the other.

## Form-submission flow

1. The browser submits a JSON object containing trimmed `name` and `email` fields directly to the Regional API Gateway REST API in `ap-southeast-2`.
2. The `dev` stage exposes `POST /contact` and invokes Lambda function `epicreads_contactus`.
3. Lambda validates the fields, generates a UUID and timestamp, and calls DynamoDB `PutItem` for table `contact_messages`.
4. DynamoDB uses `id` as the String partition key and PAY_PER_REQUEST billing.
5. Lambda calls SES to send a notification when the sender and recipient environment variables are configured.
6. Lambda execution logs flow to CloudWatch Logs through the function's IAM execution role.
7. The browser shows success only after an HTTP-success response, then resets the form. Failure leaves the values available for retry.

## IAM execution role

The Lambda execution role is separate from API Gateway and CloudFront. Its policies should grant only:

- `dynamodb:PutItem` for the `contact_messages` table resource.
- `ses:SendEmail` for the configured SES identities.
- CloudWatch Logs actions needed to create and write the Lambda log group and streams.

The project does not use AWS WAF, Cognito, SQS, or other services not listed in this implementation.

## Partial-failure limitations

The DynamoDB write and SES notification are separate operations. If DynamoDB succeeds but SES fails or lacks configuration, a lead may still be persisted without an email notification. Conversely, no SES notification is sent if required validation or DynamoDB persistence fails.

This is a learning/demo project. It records lead information and sends a notification; it does not deliver or download an ebook.

## Privacy and security boundaries

- The frontend has no AWS credentials.
- Names and email addresses should not be written to Lambda logs.
- DynamoDB records and SES notifications contain personal information and require appropriate retention and deletion procedures.
- API Gateway should have request validation, size limits, throttling, and abuse controls appropriate for public deployment.
- The diagram documents actual services used and does not claim protections that have not been verified.
