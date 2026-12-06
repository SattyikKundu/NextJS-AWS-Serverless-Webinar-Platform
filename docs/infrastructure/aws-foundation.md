# AWS Infrastructure Foundation

## 1. Purpose

This document describes the AWS infrastructure foundation implemented
for the Next.js and AWS Serverless Webinar Platform.

The foundation establishes a deployable development environment,
initial application data resources, infrastructure authorization,
operational logging, and a publicly accessible health-check endpoint.

It provides the infrastructure baseline for subsequent application
development without implementing the complete webinar business workflows.

## 2. Environment Configuration

| Property | Configuration |
|---|---|
| Environment | dev |
| AWS region | us-east-1 |
| AWS CLI profile | webinar-dev |
| CloudFormation stack | webinar-platform-dev |
| Infrastructure framework | AWS SAM |
| Lambda runtime | Node.js 24.x |
| Lambda architecture | x86_64 |
| API type | Regional REST API |
| Database | Amazon DynamoDB |
| Database billing mode | PAY_PER_REQUEST |
| Deployment artifact storage | Amazon S3 |
| Operational logging | Amazon CloudWatch Logs |

The infrastructure template supports environment-specific naming
through the EnvironmentName parameter.

Development is the only environment currently deployed and verified.
Staging and production require separate bootstrap configuration,
authorization, deployment, and verification.

## 3. Architecture Overview

```mermaid
flowchart TD
    Developer["Developer / AWS CLI / SAM"]
    Artifacts["S3 Deployment Artifact Bucket"]
    CloudFormation["CloudFormation Execution Role"]

    Developer --> Artifacts
    Developer --> CloudFormation
    Artifacts --> CloudFormation

    subgraph Stack["Development CloudFormation Stack"]
        API["API Gateway REST API"]
        Health["Health Lambda Function"]
        Logs["CloudWatch Log Group"]
        Webinars["Webinars Table"]
        Registrations["Registrations Table"]
        Notifications["Notification Jobs Table"]
        Audit["Audit Events Table"]

        API --> Health
        Health --> Logs
    end

    CloudFormation --> API
    CloudFormation --> Health
    CloudFormation --> Logs
    CloudFormation --> Webinars
    CloudFormation --> Registrations
    CloudFormation --> Notifications
    CloudFormation --> Audit

    Client["Public HTTPS Client"] --> API
```

The health function intentionally does not access DynamoDB.
The application tables are provisioned for subsequent business workflows.

## 4. Infrastructure Ownership

### 4.1 CloudFormation-Managed Resources

The AWS SAM template is located at:

`aws/template.yaml`

The initial deployment creates ten CloudFormation-managed resources.

| Logical resource | Responsibility |
|---|---|
| WebinarsTable | Webinar data storage |
| RegistrationsTable | Attendee registration data storage |
| NotificationJobsTable | Notification processing state |
| AuditEventsTable | Application audit event storage |
| HealthFunctionLogGroup | Health function execution logs |
| HealthFunction | Public API health response |
| WebinarApi | Regional REST API |
| Generated API deployment | Deployable API configuration |
| Generated API stage | Environment-specific API stage |
| Generated Lambda permission | API Gateway invocation authorization |

The generated resource identifiers are controlled by the SAM
transformation and may change as the infrastructure evolves.

### 4.2 Manually Provisioned Bootstrap Resources

The following resources are provisioned outside the application stack.

| Resource | Name |
|---|---|
| IAM developer identity | portfolio-developer |
| Lambda execution role | webinar-platform-dev-health-role |
| CloudFormation execution role | webinar-platform-dev-cloudformation-role |
| Deployment artifact bucket | webinar-platform-dev-artifacts-<AWS_ACCOUNT_ID> |
| AWS budget | webinar-platform-monthly-budget |

The bootstrap resources must exist before the application stack
can be deployed using the current deployment procedure.

The budget is an account-level monitoring resource rather than
a CloudFormation-managed application resource.

## 5. DynamoDB Data Foundation

### 5.1 Table Definitions

| Table | Partition key | Sort key |
|---|---|---|
| webinar-platform-dev-webinars | webinarId | None |
| webinar-platform-dev-registrations | webinarId | emailDigest |
| webinar-platform-dev-notification-jobs | jobKey | None |
| webinar-platform-dev-audit-events | resourceId | eventKey |

All primary key attributes use the DynamoDB String data type.

The registration table uses an email digest key rather than a raw
email address as its sort key.

The digest-generation strategy and registration uniqueness enforcement
will be implemented during registration workflow development.

### 5.2 Data Protection

All four application tables use:

- On-demand billing.
- Standard table class.
- Point-in-time recovery.
- Deletion protection.
- Retain deletion policy.
- Retain update-replacement policy.
- Default DynamoDB encryption at rest.

Deletion protection and retention policies are intentional safeguards
against accidental application data loss.

Retained tables may continue to exist and incur charges after stack
deletion or replacement.

Fixed physical table names also require deliberate handling when
recreating a stack containing previously retained tables.

### 5.3 Current Data Access Scope

The backend currently includes:

- A reusable DynamoDB SDK client.
- A reusable DynamoDB document client.
- An initial webinar read repository.
- Automated repository unit tests.
- A live DynamoDB read verification utility.

Relevant source files:

- `aws/shared/clients/dynamodb.mjs`
- `aws/shared/repositories/webinar-repository.mjs`
- `aws/tests/webinar-repository.test.mjs`
- `scripts/qa/aws/verify-webinar-read.mjs`

The repository supports an initial webinar lookup by identifier.

Application-specific writes, transactional registration processing,
secondary indexes, catalog access patterns, and notification state
transitions are deferred to subsequent implementation branches.

## 6. API Gateway and Lambda

### 6.1 Health Endpoint

The development health endpoint follows this URL structure:

`https://<API_ID>.execute-api.us-east-1.amazonaws.com/dev/health`

The endpoint is publicly accessible and does not require authentication.

A successful response contains:

```json
{
    "service": "webinar-platform-api",
    "status": "healthy",
    "environment": "dev",
    "timestamp": "2026-12-06T00:00:00.000Z"
}
```

The timestamp above is illustrative.

The endpoint returns HTTP 200 with JSON content and a no-store
cache-control directive.

The health endpoint is a liveness check. It does not establish
database availability, authentication readiness, notification
delivery, or complete application readiness.

### 6.2 Lambda Configuration

| Property | Value |
|---|---|
| Function name | webinar-platform-dev-health |
| Runtime | nodejs24.x |
| Handler | index.handler |
| Architecture | x86_64 |
| Memory | 128 MB |
| Timeout | 3 seconds |
| Environment variable | ENVIRONMENT_NAME=dev |

The function uses a dedicated execution role with restricted
CloudWatch logging permissions.

### 6.3 API Gateway Configuration

| Property | Value |
|---|---|
| API name | webinar-platform-dev-api |
| Stage | dev |
| Endpoint type | REGIONAL |
| Throttling rate | 2 requests per second |
| Throttling burst | 5 requests |
| API caching | Disabled |
| X-Ray tracing | Disabled |
| Detailed metrics | Disabled |
| Execution logging | OFF |
| Data tracing | Disabled |

These settings provide a conservative initial development
configuration.

Throttling settings will be reviewed when implementing application
workflows and concurrent registration verification.

API Gateway throttling is a best-effort traffic control mechanism
and is not a guaranteed financial spending limit.

## 7. IAM Authorization

### 7.1 Developer Identity

The development environment uses a non-root IAM identity.

The developer identity has the following AWS managed policies:

- PowerUserAccess
- IAMReadOnlyAccess
- IAMUserChangePassword

The developer also has the customer-managed policy:

`WebinarPlatformDevDeveloperIAMPolicy`

The custom policy permits passing the designated CloudFormation
execution role to the CloudFormation service.

The AWS managed PowerUserAccess policy provides broad development
permissions and is not restricted exclusively to this project.

### 7.2 CloudFormation Execution Role

Role:

`webinar-platform-dev-cloudformation-role`

Trusted service:

`cloudformation.amazonaws.com`

Customer-managed permission policy:

`WebinarPlatformDevCloudFormationExecutionPolicy`

The role is authorized to provision and manage the initial
application infrastructure, retrieve deployment artifacts,
process the SAM transformation, and pass the designated Lambda
execution role.

### 7.3 Lambda Execution Role

Role:

`webinar-platform-dev-health-role`

Trusted service:

`lambda.amazonaws.com`

Customer-managed permission policy:

`WebinarPlatformDevHealthExecutionPolicy`

The execution policy permits creating log streams and publishing
log events within the designated health function log group.

The health function does not require DynamoDB access.

### 7.4 IAM Policy Templates

Reusable policy templates are stored in:

`aws/infrastructure/iam/`

The templates were exported from the deployed IAM configuration
and sanitized before inclusion in the repository.

Account-specific resource identifiers use the placeholder:

`<AWS_ACCOUNT_ID>`

The placeholder must be replaced before submitting a policy
to AWS IAM.

### 7.5 Current Security Boundaries

The implementation separates developer authorization,
infrastructure provisioning authorization, and Lambda runtime
authorization.

The following limitations remain:

- Developer permissions are broader than project-specific access.
- Regional API Gateway provisioning permissions are not restricted
  exclusively to a single API.
- Deployment artifact read permissions cover the dedicated bucket.
- The developer currently uses long-lived IAM access credentials.
- Root access key retirement remains subject to dependency review.
- Bootstrap IAM resources are manually provisioned.

These limitations are recorded explicitly rather than representing
the development environment as a fully hardened production environment.

## 8. Deployment Artifact Storage

The dedicated deployment artifact bucket follows this naming convention:

`webinar-platform-dev-artifacts-<AWS_ACCOUNT_ID>`

Deployment artifacts use the prefix:

`webinar-platform/dev`

The bucket configuration includes:

- Block Public Access.
- Server-side encryption using Amazon S3-managed keys.
- Object versioning.
- Lifecycle management for noncurrent object versions.
- Abortion of incomplete multipart uploads.

Noncurrent object versions expire after 30 days.

Incomplete multipart uploads are aborted after seven days.

The lifecycle configuration does not automatically expire current
deployment artifact versions.

The artifact bucket is not an application asset delivery bucket.

Protected application exports and downloadable resources will be
implemented separately.

## 9. Operational Logging and Cost Controls

The health function uses the following CloudWatch log group:

`/aws/lambda/webinar-platform-dev-health`

The log retention period is seven days.

The initial cost-control approach includes:

- On-demand DynamoDB billing.
- Small Lambda memory allocation and execution timeout.
- Conservative API Gateway throttling.
- Disabled API caching.
- Disabled detailed API Gateway metrics and tracing.
- Limited CloudWatch log retention.
- S3 artifact lifecycle management.
- Account-level AWS budget monitoring.
- Removal of temporary learning resources.

Point-in-time recovery, retained tables, deployment artifacts,
API requests, and other AWS usage may generate charges.

AWS budget notifications are monitoring mechanisms rather than
hard spending limits.

## 10. Implementation Boundaries

The foundation does not yet implement:

- Public webinar catalog APIs.
- Organizer authentication and authorization.
- Webinar creation and management workflows.
- Attendee registration and cancellation.
- Transactional capacity enforcement.
- Event-driven notification processing.
- Scheduled webinar reminders.
- Email delivery.
- Meeting provider integration.
- Protected application exports.
- Automated environment promotion.
- Production infrastructure deployment.

These capabilities will be introduced through subsequent
implementation branches.

## 11. Related Documentation

- [AWS Deployment Guide](aws-deployment-guide.md)
- [AWS Foundation Verification](aws-foundation-verification.md)
- [Repository README](../../README.md)