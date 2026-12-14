# Cognito organizer authentication — setup and reproducibility

**Scope:** feature/cognito-auth development authentication and API authorization. This document distinguishes the repository owner's existing development account from a fresh AWS account. It does **not** promise a one-command bootstrap or production-ready hosted authentication.

## 1. Choose your deployment path

| Path | Intended audience | What to do |
|---|---|---|
| A — existing development deployment | Repository maintainer | Reuse the existing Cognito pool, group, app client and IAM roles. Do **not** deploy `cognito-standalone.yaml` into this environment. See [Organizer API deployment](organizer-api-deployment.md#path-a-maintain-the-existing-development-environment). |
| B — separate AWS account | Portfolio reviewer / contributor | Provision your own Cognito pool with the standalone CloudFormation template, perform the documented IAM/bootstrap steps, and deploy the SAM stack using **your** pool/client IDs. See [Organizer API deployment](organizer-api-deployment.md#path-b-reproduce-in-a-separate-aws-account). |
| C — production | Future work | Separate production Cognito, callbacks, infrastructure, security and deployment approval design are **not implemented** here. Do not reuse the localhost configuration unchanged. |

## 2. Existing development environment: reference only

The following identify the owner's deployed environment and are **not values another account should copy**:

| Setting | Existing development reference |
|---|---|
| Region | `us-east-1` |
| AWS account | `612120247054` |
| User pool | `webinar-platform-dev-organizers` / `us-east-1_CICBlgTYu` |
| Public app client | `webinar-platform-dev-organizer-client` / `5c59c64pfcinr3vmltmntje8i2` |
| Managed-login domain prefix | `webinar-platform-dev-612120247054` |
| Group | `organizers` (no IAM role assigned to the group) |
| OAuth scope | `webinar-platform-api/organizer` |
| Local callback / sign-out URL | `http://localhost:3000/auth/callback` / `http://localhost:3000/` |

The owner manually created the pool; it is **not managed by** `aws/infrastructure/cognito-standalone.yaml`. The account uses OAuth authorization code + PKCE, a public client without client secret, administrator-created users, and required TOTP MFA. An organizer must both be a member of `organizers` and receive the custom OAuth scope. Cognito IDs are not passwords, but bearer tokens, session cookies, temporary credentials, MFA enrollment secrets and authorization codes must never be published.

## 3. Path B: provision Cognito in another account

Prerequisites: authorized AWS CLI profile in **your** account, CloudFormation/Cognito deployment permissions, and awareness of Cognito Essentials costs. Choose a globally unique Cognito domain prefix in the chosen AWS region. The domain prefix is **not** the full URL.

From the repository root in VS Code PowerShell (replace `YOUR_...` values):

```powershell
$Profile = 'YOUR_AWS_PROFILE'
$Region = 'us-east-1'
$IdentityStack = 'webinar-platform-dev-identity'
$DomainPrefix = 'YOUR-GLOBALLY-UNIQUE-LOWERCASE-DOMAIN-PREFIX'

aws cloudformation deploy `
  --template-file aws/infrastructure/cognito-standalone.yaml `
  --stack-name $IdentityStack `
  --parameter-overrides `
    EnvironmentName=dev `
    "DomainPrefix=$DomainPrefix" `
    CallbackUrl=http://localhost:3000/auth/callback `
    LogoutUrl=http://localhost:3000/ `
  --region $Region --profile $Profile
if ($LASTEXITCODE -ne 0) { throw 'Cognito stack deployment failed.' }

aws cloudformation describe-stacks `
  --stack-name $IdentityStack --region $Region --profile $Profile `
  --query 'Stacks[0].Outputs' --output table
```

The output keys are `UserPoolId`, `AppClientId`, `ManagedLoginDomain`, `Issuer`, and `OrganizerScope`. **Use those outputs, not the owner's IDs**. `COGNITO_DOMAIN` in Next.js takes the *hostname* of `ManagedLoginDomain`, without `https://`.

### Organizer user (manual security step)

Create the first account through the Cognito user-pool administration workflow, verify its email, ensure it becomes `CONFIRMED`, assign the exact `organizers` group, and enroll its software-token MFA at first interactive sign-in. Do not put credentials, emails, MFA seed data, or passwords in source control or CloudFormation parameters. You may inspect membership without displaying credentials:

```powershell
$UserPoolId = 'YOUR_USER_POOL_ID_FROM_CLOUDFORMATION'
aws cognito-idp list-users-in-group `
  --user-pool-id $UserPoolId --group-name organizers `
  --region $Region --profile $Profile `
  --query 'Users[].{Username:Username,Status:UserStatus}' --output table
```

An empty result means no user has been assigned organizer access. Complete [Path B infrastructure bootstrap and SAM deployment](organizer-api-deployment.md#path-b-reproduce-in-a-separate-aws-account) before expecting the AWS-protected identity endpoint to work.

## 4. Configure local Next.js

Copy `nextjs/.env.example` to the **ignored** `nextjs/.env.local`. Populate these values for *your* deployed environment:

```dotenv
APP_ORIGIN=http://localhost:3000
COGNITO_AWS_REGION=us-east-1
COGNITO_USER_POOL_ID=YOUR_USER_POOL_ID_FROM_CLOUDFORMATION
COGNITO_CLIENT_ID=YOUR_APP_CLIENT_ID_FROM_CLOUDFORMATION
COGNITO_DOMAIN=YOUR_DOMAIN_PREFIX.auth.us-east-1.amazoncognito.com
NEXT_PUBLIC_API_BASE_URL=YOUR_WEBINAR_API_BASE_URL_FROM_SAM_STACK_OUTPUT
```

The `NEXT_PUBLIC_API_BASE_URL` comes from the application stack's `WebinarApiBaseUrl` **after** SAM deployment, not from Cognito. See [Step D](organizer-api-deployment.md#step-d-verify-the-deployed-authorization-boundary). The current Next.js proxy explicitly supports HTTPS `execute-api` URLs ending in `/dev`; staging and production routing require separate implementation and verification. Do not enter placeholder strings as if they were actual values.

Run `npm --prefix nextjs ci` and `npm --prefix nextjs run dev`, then visit `http://localhost:3000/auth/login` for local authentication. No separate Vercel callback is registered by this localhost-only setup.

## 5. Ownership, limits and cleanup

- The owner's existing Cognito pool is manually managed. The standalone template is for a **new** pool, not an in-place import or upgrade.
- The standalone stack is intentionally independent of the SAM application stack. Pass the Cognito outputs to the SAM parameters `OrganizerUserPoolId` and `OrganizerAppClientId` in other accounts.
- CI/CD is configured for the owner's account and protected `main`; another account needs its own artifact bucket, roles and deployment credentials before automation can be reused. See [deployment guide](organizer-api-deployment.md).
- The authenticated Next.js dashboard and protected AWS organizer identity Lambda/API route are implemented and the owner's AWS development deployment workflow succeeded on December 11, 2026. **Browser-level protected identity acceptance remains unrecorded until Step D is checked.**
- The standalone pool has a `Retain` policy: deleting its CloudFormation stack may leave the user pool and associated resources behind. Review retained resources and AWS charges before cleanup. DynamoDB tables in the app stack also have retention/deletion controls.
- Vercel hosting alone is **not** evidence that remote Cognito sign-in works. Production auth configuration, callback allowlists and infrastructure are separately deferred.
