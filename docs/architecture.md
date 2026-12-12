# Architecture

## System diagram

```mermaid
flowchart LR
    B[Browser]

    subgraph DNS[DNS]
        R53[Route 53 DNS]
    end

    subgraph Website[Website delivery]
        CF[CloudFront distribution]
        S3[(Amazon S3 static website assets)]
    end

    ACM[ACM certificate<br/>us-east-1]

    subgraph API[Serverless API — ap-southeast-2]
        APIGW[API Gateway Regional REST API<br/>dev stage<br/>POST /contact]
        LAMBDA[Lambda epicreads_contactus]
        DDB[(DynamoDB contactmessages<br/>id String partition key<br/>PAY_PER_REQUEST)]
        SES[Amazon SES notification]
        CW[Amazon CloudWatch Logs]
    end

    B -->|DNS lookup| R53
    R53 -->|Website DNS| CF
    ACM -->|TLS certificate for CloudFront| CF
    B -->|Static asset requests| CF
    CF --> S3

    B -->|POST JSON name and email| APIGW
    APIGW --> LAMBDA
    LAMBDA --> DDB
    LAMBDA --> SES
    LAMBDA -->|Execution logs| CW
```

## Request paths

### Website delivery

1. The browser resolves the site domain through Route 53. Domain registration itself remains at Hostinger.
2. CloudFront receives the browser request and serves the static website from S3.
3. ACM provides the TLS certificate to CloudFront. The certificate is stored in `us-east-1`, as required for CloudFront.

### Lead capture

1. The browser prevents normal form navigation and sends `name` and `email` as JSON to `POST /contact` on the API Gateway Regional REST API.
2. API Gateway routes the request to the `epicreads_contactus` Lambda function in `ap-southeast-2`.
3. Lambda writes the lead to the `contactmessages` DynamoDB table, whose partition key is `id` of type String and which uses `PAY_PER_REQUEST` billing.
4. Lambda sends an SES email notification.
5. Lambda execution logs are written to CloudWatch Logs through the Lambda execution role.

## Security and privacy boundaries

- The API endpoint is public unless additional controls have been added to API Gateway.
- The frontend contains no AWS credentials.
- DynamoDB records and SES notifications may contain personal information and should be handled according to the project's retention and privacy requirements.
- CloudWatch logs must not record names, email addresses, or request payloads.
- AWS IAM permissions should be reviewed regularly and limited to the resources and actions the Lambda function requires.

This is a learning/demo flow. The form does not deliver an ebook.
