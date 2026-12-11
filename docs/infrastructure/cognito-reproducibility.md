# Cognito Authentication: Existing Environment and Reproduction

## Existing development environment (manual bootstrap)

- AWS region: `us-east-1`.
- User pool: `webinar-platform-dev-organizers` (`us-east-1_CICBlgTYu`).
- Public app client: `webinar-platform-dev-organizer-client` (`5c59c64pfcinr3vmltmntje8i2`).
- Cognito domain prefix: `webinar-platform-dev-612120247054`.
- Custom scope: `webinar-platform-api/organizer`.
- Group: `organizers`; no IAM role.
- OAuth code + PKCE, no client secret, local callback `http://localhost:3000/auth/callback`, logout `http://localhost:3000/`.
- MFA required and administrator-created accounts; confirm TOTP enrollment during first interactive sign-in.

These are public identifiers, **not AWS credentials**. Never commit access tokens, refresh tokens, passwords, temporary codes, or `.env.local` files.

## Deploy equivalent resources in another AWS account

The **reference-only** `aws/infrastructure/cognito-standalone.yaml` is an independently deployable CloudFormation template that creates a new organizer pool, group, API scope, public OAuth app client, and Cognito hosted domain.

**Do not deploy it into the existing development account with the current domain prefix.** It is not imported into the existing `aws/template.yaml` stack, and doing so would either create duplicate resources or collide with existing names. Manual resources remain outside CloudFormation management until an explicitly planned import.

For an account with configured AWS CLI credentials and CloudFormation permissions, choose a unique domain prefix and run:

```powershell
aws cloudformation deploy `
  --template-file aws/infrastructure/cognito-standalone.yaml `
  --stack-name webinar-platform-dev-identity `
  --parameter-overrides `
    EnvironmentName=dev `
    DomainPrefix=YOUR-UNIQUE-DOMAIN-PREFIX `
    CallbackUrl=http://localhost:3000/auth/callback `
    LogoutUrl=http://localhost:3000/ `
  --region us-east-1 `
  --profile YOUR_AWS_PROFILE
```

Retrieve the outputs via `aws cloudformation describe-stacks --stack-name webinar-platform-dev-identity --query 'Stacks[0].Outputs' --region us-east-1 --profile YOUR_AWS_PROFILE`. Create the first organizer account **manually and securely**, then assign the `organizers` group and enroll an authenticator app. Emails and MFA are never provisioned as plaintext CloudFormation parameters.

**Cost and cleanup:** Cognito Essentials might incur charges. The user pool uses CloudFormation `Retain` to prevent accidental removal of identities; deleting the stack will not automatically delete the retained pool. Inspect resources and costs before teardown.

## Local Next.js setup

Copy `nextjs/.env.example` to the ignored `nextjs/.env.local`. Set the new server-side variables shown in that file, then run `npm --prefix nextjs install`, `npm --prefix nextjs run dev`, and open `http://localhost:3000/auth/login`.

Required server configuration:

```text
APP_ORIGIN=http://localhost:3000
COGNITO_AWS_REGION=us-east-1
COGNITO_USER_POOL_ID=<your user pool output>
COGNITO_CLIENT_ID=<your app client output>
COGNITO_DOMAIN=<your managed-login domain hostname>
```

Never paste production secrets into a public GitHub issue or test report. Cognito IDs and domains are non-secret settings, but access/refresh tokens are confidential.

## Current scope and remaining work

This branch's first batch handles Next.js login, callback, session refresh/logout, protected dashboard and a Next.js identity endpoint. It **does not yet provision** the protected AWS API Gateway/Lambda identity endpoint. That endpoint, deployment-role permission changes, full end-to-end testing and hosted Preview callback policy are separate parts of this branch; do not claim they are complete from this package alone.

The local access token is verified cryptographically against Cognito JWKS; the custom scope **and** `organizers` membership are mandatory. ID tokens are validated separately. Browser-visible JavaScript has no access to authentication cookies. Development flow intentionally uses localhost and **must not** be promoted unchanged to Vercel production; production authentication requires separate identity and backend environment decisions.

CloudFormation is a reference deployment, not proof that a third party can bootstrap the complete repository automatically. The remaining IAM/bootstrap instructions and cross-stack wiring must be documented before claiming complete one-command reproducibility.
