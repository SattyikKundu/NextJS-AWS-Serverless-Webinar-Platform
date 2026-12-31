# Next.js + AWS Serverless Webinar Platform

A webinar registration and management platform integrating WordPress, Elementor, Next.js, and AWS serverless services.

## Project Overview

The platform provides a public-facing WordPress website for webinar discovery and registration, an authenticated Next.js organizer dashboard, and an AWS serverless backend for authoritative business operations.

The project is being developed incrementally, with infrastructure, application functionality, security, automated verification, and deployment workflows introduced through controlled implementation stages.

The development AWS stack now includes Cognito-protected organizer webinar management, a public webinar catalog, and a transactional public registration API. The WordPress registration interface, notification workflows, and production hardening remain future work.

## Technology Stack

| Layer | Technology | Responsibility | Implementation status |
|---|---|---|---|
| Public website | WordPress, Elementor | Webinar catalog and public registration interface | Public catalog integration implemented; registration form not yet implemented |
| Organizer application | Next.js, React, TypeScript, Tailwind CSS | Authenticated webinar management interface | Cognito-protected organizer webinar management implemented |
| Frontend hosting | Vercel | Next.js application hosting | Initial deployment established |
| WordPress hosting | AccuWeb Hosting | Public website hosting | Planned integration |
| Backend | AWS Lambda, API Gateway | Application APIs and server-side processing | Health, organizer identity/management, public catalog, and registration APIs deployed in dev |
| Data storage | Amazon DynamoDB | Webinar, registration, notification, and audit records | Four tables deployed; webinar and registration writes implemented |
| Authentication | Amazon Cognito | Organizer authentication | Local login, PKCE, MFA, JWT/group verification, refresh and logout implemented |
| Event processing | Amazon EventBridge | Application event distribution | Planned |
| Background processing | Amazon SQS | Asynchronous processing and failure handling | Planned |
| Scheduling | Amazon EventBridge Scheduler | Scheduled webinar reminders | Planned |
| Email | Amazon SES | Registration confirmations and notifications | Planned |
| File storage | Amazon S3 | Deployment artifacts and protected application exports | Deployment artifact storage established |
| Security | AWS IAM, AWS STS | Infrastructure and runtime authorization | Deployment and runtime IAM roles configured; registration runtime role managed by SAM |
| Observability | Amazon CloudWatch | Operational logging and monitoring | Dedicated Lambda log groups with seven-day retention |
| Cost management | AWS Budgets | AWS cost monitoring and notifications | Initial budget configured |
| Infrastructure | AWS SAM, CloudFormation | Infrastructure as code | Development foundation deployed |
| Automation | GitHub Actions | Continuous integration and deployment workflows | Development CI/CD established |

Implementation status reflects the current development foundation rather than the complete planned application architecture.

## Repository Structure

```text
.github/       GitHub Actions workflows
wordpress/     WordPress and Elementor integration
nextjs/        Next.js organizer application
aws/           AWS infrastructure and backend functions
docs/          Engineering and infrastructure documentation
scripts/       Development and operational utilities
samples/       Sample API payloads and demonstration data
```

### AWS Backend Structure

The `aws/functions/` directory contains health, organizer-identity, organizer-webinars, public-webinars, and public-registration handlers. Shared domain and repository modules are in `aws/shared/`; automated backend tests are in `aws/tests/`. The authoritative SAM stack definition is `aws/template.yaml`.

`aws/infrastructure/iam/` contains reusable bootstrap role/policy templates and historical deployed snapshots. The public registration **runtime role is created by SAM**; the matching JSON files in that directory are references, not additional roles to create manually. See [Registration IAM and deployment reproducibility](docs/infrastructure/public-registration-reproducibility.md).

## Local Development

### Prerequisites

- Node.js 24.x and npm
- Git
- AWS CLI v2
- AWS SAM CLI
- An appropriately configured AWS account and authorized non-root development identity for AWS deployment
- WordPress and PHP environment for testing the WordPress integration

Docker is not required for the current native AWS SAM build and deployment workflow.

### Next.js Setup

From the repository root:

```powershell
cd nextjs
npm install
npm run dev
```

Open `http://localhost:3000` to view the application.

### AWS Backend Setup

From the repository root:

```powershell
npm --prefix aws ci
```

The AWS backend workspace includes the AWS SDK for JavaScript, reusable DynamoDB client configuration, repository modules, and automated tests.

AWS credentials must be supplied through an appropriately configured AWS credential provider rather than hardcoded into application source files.

### Validation

#### Next.js Application

From the repository root:

```powershell
npm --prefix nextjs run lint
npm --prefix nextjs run build
```

#### AWS Backend Unit Tests

```powershell
npm --prefix aws test
```

Backend tests cover the foundation, organizer webinar operations, public catalog, registration request handling, duplicate detection, and transactional seat accounting. The original foundation suite covered:

- Health endpoint response behavior.
- HTTP response headers.
- Environment configuration.
- Timestamp generation.
- DynamoDB repository command construction.
- Missing webinar records.
- Invalid repository inputs.
- Missing table configuration.
- Repository error propagation.

#### AWS Infrastructure Validation

```powershell
sam validate `
    --lint `
    --template-file aws/template.yaml `
    --region us-east-1 `
    --profile webinar-dev
```

The original AWS bootstrap and deployment procedures are documented in the AWS Deployment Guide. For Branch 08 prerequisites and the updated deployment parameter, see the [registration reproducibility guide](docs/infrastructure/public-registration-reproducibility.md).

## Environment Configuration

### Next.js Environment

The Next.js environment template is located at:

`nextjs/.env.example`

Copy it to the ignored `nextjs/.env.local`. Use your Cognito stack outputs for the server-only `COGNITO_*` values, and the deployed application stack `WebinarApiBaseUrl` output for `NEXT_PUBLIC_API_BASE_URL`. Never commit tokens, credentials, or MFA material. Follow the [Cognito reproducibility guide](docs/infrastructure/cognito-reproducibility.md) for environment-specific setup.

Never commit credentials, access keys, API secrets, or real user data.

### AWS Development Environment

| Property | Configuration |
|---|---|
| Environment | dev |
| AWS region | us-east-1 |
| AWS CLI profile | webinar-dev |
| CloudFormation stack | webinar-platform-dev |
| Infrastructure template | aws/template.yaml |
| Lambda runtime | Node.js 24.x |

The development environment uses a named AWS CLI profile associated with an authorized non-root identity.

Account-specific identifiers are resolved during deployment or represented using placeholders in reusable infrastructure documentation.

Local Cognito authentication is implemented; Vercel-hosted authentication still requires appropriate runtime variables and registered callback/logout URLs. AWS staging and production backend environments have not yet been provisioned. Vercel production hosting is established for the frontend foundation only.

## AWS Infrastructure Foundation

### Infrastructure Architecture

```mermaid
flowchart TD
    Developer["Developer / AWS CLI / SAM"]
    Artifacts["Amazon S3 Deployment Artifacts"]
    CF["AWS CloudFormation"]

    Developer --> Artifacts
    Developer --> CF
    Artifacts --> CF

    subgraph AWS["Development AWS Infrastructure"]
        API["Amazon API Gateway"]
        Lambda["AWS Lambda Health Function"]
        Logs["Amazon CloudWatch Logs"]
        DB["Amazon DynamoDB - Four Application Tables"]

        API --> Lambda
        Lambda --> Logs
    end

    CF --> API
    CF --> Lambda
    CF --> Logs
    CF --> DB

    Client["Public HTTPS Client"] --> API
```

The diagram above records the initial infrastructure foundation. The current stack additionally contains organizer and public webinar APIs, the registration Lambda, and associated runtime roles and logs. The health function remains a lightweight public liveness endpoint without database access.

### Deployed Application Resources

| AWS service | Resource | Responsibility |
|---|---|---|
| API Gateway | webinar-platform-dev-api | Regional REST API |
| Lambda | webinar-platform-dev-health | Public health endpoint |
| Lambda | webinar-platform-dev-organizer-identity | Cognito-protected organizer identity endpoint |
| Lambda | webinar-platform-dev-organizer-webinars | Organizer webinar management |
| Lambda | webinar-platform-dev-public-webinars | Public webinar catalog |
| Lambda | webinar-platform-dev-public-registration | Public attendee registration and seat reservation |
| DynamoDB | webinar-platform-dev-webinars | Webinar records |
| DynamoDB | webinar-platform-dev-registrations | Attendee registration records |
| DynamoDB | webinar-platform-dev-notification-jobs | Notification processing state |
| DynamoDB | webinar-platform-dev-audit-events | Application audit events |
| CloudWatch Logs | /aws/lambda/webinar-platform-dev-health | Health function execution logs |
| CloudWatch Logs | /aws/lambda/webinar-platform-dev-organizer-identity | Organizer identity execution logs |
| CloudWatch Logs | /aws/lambda/webinar-platform-dev-public-registration | Public registration execution logs |

The original infrastructure foundation contained ten CloudFormation-managed resources. feature/cognito-auth subsequently added the protected organizer identity Lambda, its log group, and API Gateway authorization. The ten-resource figure describes the historical baseline.

Separate bootstrap resources provide deployment artifact storage, developer authorization, infrastructure execution authorization, and Lambda runtime authorization.

### Data Protection and Operational Controls

The development infrastructure includes:

- DynamoDB on-demand billing.
- DynamoDB point-in-time recovery.
- DynamoDB deletion protection.
- CloudFormation table retention policies.
- Dedicated Lambda execution permissions.
- Separate CloudFormation execution permissions.
- Private deployment artifact storage.
- S3 encryption, versioning, and lifecycle management.
- API Gateway throttling.
- Seven-day CloudWatch log retention.
- Account-level AWS budget monitoring.

The current development authorization configuration includes broad developer permissions and regional API Gateway provisioning permissions.

Automated development deployment authorization has been established through scoped IAM permissions and GitHub OIDC. Further application-level security hardening will be introduced during subsequent implementation stages.

### Health Endpoint

The deployed health endpoint follows this URL structure:

`https://<API_ID>.execute-api.us-east-1.amazonaws.com/dev/health`

Example successful response:

```json
{
    "service": "webinar-platform-api",
    "status": "healthy",
    "environment": "dev",
    "timestamp": "2026-12-06T00:00:00.000Z"
}
```

The timestamp is illustrative.

The endpoint returns HTTP 200, JSON content, and a no-store cache-control directive.

The endpoint confirms API and Lambda liveness rather than complete application readiness.

The actual deployed endpoint can be retrieved from the CloudFormation stack outputs.

## Infrastructure Documentation

| Document | Description |
|---|---|
| [AWS Infrastructure Foundation](docs/infrastructure/aws-foundation.md) | Architecture, infrastructure ownership, data resources, security boundaries, and operational controls |
| [AWS Development Deployment Guide](docs/infrastructure/aws-deployment-guide.md) | Bootstrap configuration, SAM deployment, verification, and troubleshooting procedures |
| [AWS Foundation Verification Record](docs/infrastructure/aws-foundation-verification.md) | Recorded test results, deployment evidence, configuration verification, and temporary resource cleanup |
| [IAM Policy Templates](aws/infrastructure/iam/) | Sanitized permission policies and service trust relationships |
| [Public Registration Reproducibility](docs/infrastructure/public-registration-reproducibility.md) | Branch 08 roles, secret, deployment policy, workflow, and verification |
| [CI/CD and Deployment Environments](docs/infrastructure/cicd-deployment-guide.md) | Continuous integration, deployment automation, environment configuration, and recovery procedures |
| [CI/CD Verification Record](docs/infrastructure/cicd-verification.md) | Historical Branch 03 deployment acceptance |
| [Cognito Reproducibility](docs/infrastructure/cognito-reproducibility.md) | Existing development pool and independent AWS-account setup |
| [Organizer API Deployment](docs/infrastructure/organizer-api-deployment.md) | IAM/bootstrap steps, environment-specific deployment, and endpoint testing |
| [feature/cognito-auth Verification](docs/infrastructure/cognito-auth-verification.md) | Development deployment evidence, remaining integration checks, and limitations |

The IAM templates contain account-specific placeholders that must be replaced before submission to AWS IAM.

## Current Implementation Status

**Phase: Branch 08 — public registration API deployed and live-verified in development**

### Completed

- Repository structure and development scaffolding.
- Initial Next.js application.
- WordPress plugin entry point.
- AWS backend package configuration.
- Reusable DynamoDB SDK client configuration.
- Initial webinar read repository.
- Health-check Lambda function.
- Automated health function and repository tests.
- Non-root AWS developer configuration.
- Separate CloudFormation and Lambda execution roles.
- Private S3 deployment artifact storage.
- AWS SAM infrastructure definition.
- Successful development CloudFormation deployment.
- Regional API Gateway REST API.
- Four permanent DynamoDB application tables.
- CloudWatch operational logging.
- Infrastructure configuration verification.
- Temporary AWS learning resource cleanup.
- Infrastructure architecture and deployment documentation.
- Automated GitHub Actions continuous integration.
- Node.js 24-based CI/CD action configuration.
- OIDC-authenticated AWS development deployment.
- Scoped GitHub deployment IAM role and permissions.
- Immutable GitHub OIDC subject-based trust restrictions.
- Validated SAM deployment artifact transfer.
- Protected main branch and mandatory CI status checks.
- GitHub production environment configuration.
- Vercel frontend hosting and environment separation.
- CI/CD deployment and verification documentation.
- Cognito Managed Login (OAuth code with PKCE), MFA, validated tokens, secure session refresh and logout in local development.
- Protected organizer dashboard and Next.js identity endpoints.
- Cognito-authorized organizer identity Lambda and API Gateway route.
- Version-controlled Cognito CloudFormation and scoped IAM templates for reproduction.
- Successful AWS development deployment workflow run 48777794810 on merged main commit 67367f4.
- Authenticated organizer webinar creation, editing, and publishing.
- Public webinar catalog integrated with WordPress.
- Public registration Lambda, Secrets Manager-backed HMAC identity digest, transactional DynamoDB writes, duplicate protection, and atomic seat accounting.
- Branch 08 live test: first and duplicate registration both returned HTTP 202; available seats changed from 5 to 4.

### Recorded Verification Results

| Verification activity | Result |
|---|---|
| AWS backend unit tests | 14 passed, 0 failed |
| Initial live DynamoDB repository read | Passed |
| SAM template validation | Passed |
| SAM application build | Passed |
| CloudFormation deployment | CREATE_COMPLETE |
| CloudFormation resources created | 10 of 10 |
| Permanent API health check | HTTP 200 |
| DynamoDB application tables | 4 of 4 active |
| CloudWatch log delivery | Verified |
| IAM policy template export | 5 of 5 validated |
| Temporary learning resource cleanup | 5 of 5 removed |
| Post-cleanup API health check | HTTP 200 |
| Next.js continuous integration | Passed |
| AWS backend continuous integration | Passed |
| GitHub OIDC authentication | Passed |
| Automated AWS development deployment | Passed — no-change deployment |
| Main branch protection | Verified |
| GitHub production environment | Configured — main only |
| Vercel initial production deployment | Ready |
| Protected pull request #1 | Merged — bf7c50a |
| Main-branch continuous integration | Passed — workflow run 48209236964 |
| Vercel feature Preview and post-merge production deployments | Ready |
| Permanent main-branch AWS deployment | Passed — workflow run 48209345183 |

These results describe the implemented infrastructure foundation and do not constitute acceptance of the complete webinar application.

**feature/cognito-auth update:** The historical 14-test and ten-resource results above are from the original AWS foundation. feature/cognito-auth passed 22 backend tests, SAM validation, a local Next.js production build, and local Cognito login/MFA/dashboard/logout checks; development deployment workflow [48777794810](https://github.com/SattyikKundu/NextJS-AWS-Serverless-Webinar-Platform/actions/runs/48777794810) succeeded. Authenticated/unauthenticated browser tests against the new deployed identity endpoint remain pending. See [feature/cognito-auth Verification](docs/infrastructure/cognito-auth-verification.md).

### Current Public API

- `GET /public/webinars`: published upcoming webinars and remaining seats.
- `GET /public/webinars/{id}`: one public webinar.
- `POST /api/registrations`: accepts `{ "webinarId": "...", "name": "...", "email": "..." }` and returns a generic HTTP 202 acceptance message for first and duplicate submissions. Unavailable or full webinars may return HTTP 409.

Registration requires a stable 32+ byte secret in AWS Secrets Manager. Pass its ARN as `RegistrationDigestSecretArn` during SAM deployment. See the [registration reproducibility guide](docs/infrastructure/public-registration-reproducibility.md) for prerequisites, IAM roles, and the GitHub deployment workflow.

**Branch 08 verification:** 49 backend tests passed, SAM build and validation passed, CloudFormation reached `UPDATE_COMPLETE`, and a live first/duplicate registration test consumed exactly one seat. Earlier test counts and CloudFormation resource counts below are historical baselines, not current totals.

### Upcoming Implementation

- Hosted production organizer authentication and authorization (local development authentication is implemented).
- Public WordPress/Elementor registration form and end-to-end attendee experience.
- Registration cancellation and capacity release.
- Event-driven notification processing.
- Scheduled reminders and email delivery.
- Meeting provider integration.
- Organizer registration management.
- Attendance and follow-up workflows.
- Protected application resources and exports.
- Application-level security, concurrency, and performance verification.
- Production deployment and operational hardening.

## Development Principles

- Infrastructure defined and maintained as code
- Least-privilege AWS access
- Backend enforcement of authorization and business rules
- Environment separation
- Automated verification and traceability
- Secure handling of credentials and user information
- Incremental implementation with documented acceptance checks