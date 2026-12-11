# Organizer identity API — Branch 04

## Purpose and existing deployment boundaries

This package adds `GET /organizer/me` to the **existing** AWS SAM REST API. API Gateway requires the Cognito OAuth access-token scope `webinar-platform-api/organizer` and verifies Cognito tokens. Lambda additionally verifies token type, public app-client ID, group membership `organizers`, and subject. `/health` remains public. No DynamoDB permissions are needed for this identity-only endpoint.

Keep the existing Cognito user pool (`us-east-1_CICBlgTYu`), app client (`5c59c64pfcinr3vmltmntje8i2`) and IAM deployment roles intact. The independent `aws/infrastructure/cognito-standalone.yaml` is intended ONLY for a **new account or environment**, not for creating a second Cognito pool in the current account.

## File placement and change inventory

- **New:** `aws/functions/organizer-identity/index.mjs` and `index.test.mjs`.
- **New:** `aws/infrastructure/iam/organizer-identity-role-trust-policy.json` and `organizer-identity-execution-policy.json`.
- **Replace existing template file:** `aws/infrastructure/iam/cloudformation-execution-policy.json` with the provided file. It preserves the original statement set and adds three restricted permissions for the new Lambda, log group and execution role.
- **New:** `scripts/qa/apply-branch04-organizer-sam.ps1` — one-time, idempotent patch for `aws/template.yaml` (do not replace the entire SAM template).
- **New:** `nextjs/app/api/organizer/backend-identity/route.ts` — server-side API proxy; does not expose access-token cookies to browser JavaScript.

## Step A: apply SAM changes once (local, no AWS mutation)

From repository root, on `feature/cognito-auth`:

```powershell
.\scripts\qa\apply-branch04-organizer-sam.ps1
node --test aws/functions/organizer-identity/index.test.mjs
npm --prefix aws test
sam validate --lint --template-file aws/template.yaml --region us-east-1 --profile webinar-dev
sam build --template-file aws/template.yaml --build-dir .aws-sam/build --region us-east-1 --profile webinar-dev
```

Do not commit local `.env.local`, `.aws-sam`, tokens or administrative credentials.

## Step B: provision least-privilege IAM (AWS administrative permissions required)

The live existing role is named `webinar-platform-dev-cloudformation-role`, with managed policy `WebinarPlatformDevCloudFormationExecutionPolicy`. Its original policy permits only the existing health Lambda. **It must be updated before deploying the new Lambda.** The GitHub OIDC deployment role and its existing policy do not require changes.

1. In the IAM Console, create a **customer managed** policy named `WebinarPlatformDevOrganizerIdentityExecutionPolicy` using the full JSON in `aws/infrastructure/iam/organizer-identity-execution-policy.json`. Replace `<AWS_ACCOUNT_ID>` with the target account's 12-digit ID. The only permissions are `logs:CreateLogStream` and `logs:PutLogEvents` scoped to the new Lambda log group.
2. Create an IAM role named `webinar-platform-dev-organizer-identity-role` with **Custom trust policy**, pasting all of `organizer-identity-role-trust-policy.json`. Attach ONLY `WebinarPlatformDevOrganizerIdentityExecutionPolicy` to this role. No AWS managed Lambda basic role is necessary because logging is covered by the dedicated policy. No permission boundary changes are assumed.
3. Open existing customer managed policy **`WebinarPlatformDevCloudFormationExecutionPolicy`** in IAM → Policies, choose **Edit** → JSON, and replace its policy document with the full provided replacement `cloudformation-execution-policy.json` after replacing `<AWS_ACCOUNT_ID>`. Save a new default version. It retains the original permissions and adds permissions only for the organizer-identity Lambda, its log group and `iam:PassRole` to the dedicated Lambda role.
4. Verify the policy is still attached to **`webinar-platform-dev-cloudformation-role`**. If this account's IAM developer profile does not have policy-edit privileges, perform these one-time IAM operations using an authorized administrator. Do not broaden the GitHub role or use the root account simply to bypass an authorization error.

**Policy names (case-sensitive):** `WebinarPlatformDevOrganizerIdentityExecutionPolicy` and `WebinarPlatformDevCloudFormationExecutionPolicy`. **Role names (case-sensitive):** `webinar-platform-dev-organizer-identity-role` and `webinar-platform-dev-cloudformation-role`. IAM resource ARNs and replacement JSON are version-controlled, with account placeholders for portability.

## Step C: deploy to AWS development only

After IAM bootstrap, use the already established deployment workflow on the protected `main` branch **after PR merge**, or perform a documented local SAM deployment with the existing `webinar-dev` profile. The current SAM template's Cognito parameter defaults target the verified **development** pool and client. For another environment, override **both** `OrganizerUserPoolId` and `OrganizerAppClientId` with the values returned by its own Cognito CloudFormation stack. Never point a production backend at a development user pool.

Do not deploy from the feature branch through the main-only OIDC role. The standard GitHub workflow runs only from `main` and will perform SAM deployment and the existing health check after integration. No production AWS backend is provisioned by these instructions.

## Step D: validate the endpoint without exposing bearer tokens

After AWS deployment, start Next.js locally with `NEXT_PUBLIC_API_BASE_URL=https://b9bq2t14j0.execute-api.us-east-1.amazonaws.com/dev` and the existing Cognito configuration in ignored `nextjs/.env.local`. Sign in with an account in the Cognito `organizers` group, then open:

- `http://localhost:3000/api/organizer/backend-identity` — expects `200` and `{subject, username, role: "organizer", environment: "dev"}`.
- In a private browser window with no session, the same local route should return `401`.
- `https://b9bq2t14j0.execute-api.us-east-1.amazonaws.com/dev/organizer/me` without a bearer token should be rejected by API Gateway (normally HTTP `401`).
- `/dev/health` should still return its existing public healthy response.

Do not paste access tokens, cookies, authorization codes, MFA QR codes or identity headers into chat, logs, GitHub issues or public evidence files. API Gateway authorization is **not** bypassed for testing. A truly infrastructure-changing rollout and rollback remain separate operational verification tasks.

## Reproducibility for GitHub reviewers

A reviewer in another AWS account first deploys `aws/infrastructure/cognito-standalone.yaml` with unique domain prefix and approved callback URLs, creates and enrolls an organizer user, and then deploys the core SAM stack with the **two new Cognito IDs supplied as parameter overrides**. The reviewer must bootstrap an artifact bucket, the CloudFormation execution role, existing health execution role, and the new identity execution role and scoped policies as documented. Role/account/pool identifiers are not copyable unchanged across accounts. The repository's manual bootstrap roles are deliberately separate from application stack resources, so the process is reproducible but **not yet a one-command clean-account deployment**.

AWS costs may apply, especially for Cognito Essentials, data protection, CloudWatch and AWS SAM resources. Review cost controls before deployment; do not casually delete retained or deletion-protected DynamoDB tables.
