# Organizer identity API â€” deployment and verification (feature/cognito-auth)

**Implemented in development:** `GET /organizer/me` on the existing AWS SAM REST API. API Gateway uses a Cognito authorizer requiring the `webinar-platform-api/organizer` scope. The Lambda additionally checks token type, app-client ID, `organizers` group membership and subject. `GET /health` remains public. No DynamoDB access is required by this identity-only Lambda.

**Choose a path before copying commands.** An existing AWS account, a fresh account and a future production environment have different prerequisites. Example account IDs, API IDs, profiles and stack names are **not portable deployment values**.

## Path A: maintain the existing development environment

This path describes the repository owner's already-provisioned resources:

- AWS region: `us-east-1`; account: `612120247054`; profile: `webinar-dev`.
- SAM stack: `webinar-platform-dev`; dedicated organizer Lambda role: `webinar-platform-dev-organizer-identity-role`.
- Existing Cognito user pool: `us-east-1_CICBlgTYu`; app client: `5c59c64pfcinr3vmltmntje8i2`.
- Existing GitHub workflow: `.github/workflows/deploy-aws-dev.yml`, manual dispatch from protected `main` only.

**Do not deploy** `aws/infrastructure/cognito-standalone.yaml` into this environment. It is **not** the management template for the existing, manually created Cognito pool. Do not recreate the existing IAM roles or rerun the one-time SAM patch script: `aws/template.yaml` already includes the feature/cognito-auth changes.

Following the merged PR #2, workflow run [48777794810](https://github.com/SattyikKundu/NextJS-AWS-Serverless-Webinar-Platform/actions/runs/48777794810) completed successfully at commit `67367f4` on December 11, 2026. This confirms that the workflow completed, but **does not replace the authorization checks in Step D**.

To deploy a *later, approved* change to this existing environment, use the existing main-only GitHub workflow. No new AWS Console setup is needed merely to repeat Step D.

## Path B: reproduce in a separate AWS account

This is a **manual-bootstrap plus infrastructure-as-code** process, not a one-command bootstrap. Another contributor must not reuse the owner's IDs or GitHub deployment role.

1. Configure a non-root AWS CLI profile and region, verify identity with `aws sts get-caller-identity`, and decide on a unique environment/domain prefix. Review potential AWS charges.
2. Deploy `aws/infrastructure/cognito-standalone.yaml` and retrieve the `UserPoolId`, `AppClientId`, `ManagedLoginDomain` and other outputs as described in [Cognito reproducibility](cognito-reproducibility.md#3-path-b-provision-cognito-in-another-account).
3. Bootstrap the SAM deployment artifact bucket and application IAM roles. See the repository's [AWS development deployment guide](aws-deployment-guide.md) and [CI/CD deployment guide](cicd-deployment-guide.md) for the **existing** baseline. Their example names, profiles, account placeholders and GitHub OIDC trust conditions require adaptation to the new account and repository. The complete fresh-account bootstrap is **not yet an automated, validated end-to-end installer**.
4. Create the organizer Lambda customer-managed policy from `aws/infrastructure/iam/organizer-identity-execution-policy.json`, replacing every `<AWS_ACCOUNT_ID>` placeholder. Create `webinar-platform-dev-organizer-identity-role` from `organizer-identity-role-trust-policy.json` and attach the policy. The role trusts only Lambda and the policy provides only the new log group's write actions.
5. Create or update the CloudFormation execution policy using the *entire* `aws/infrastructure/iam/cloudformation-execution-policy.json`, replacing `<AWS_ACCOUNT_ID>` and confirming the existing baseline IAM policy/role setup. Attach it to the intended CloudFormation execution role. The added permissions cover the organizer Lambda, log group and restricted `iam:PassRole`. Existing policy statements also cover the baseline DynamoDB, health Lambda, API Gateway and artifact resources. Do not replace an unrelated account's existing policy without review.
6. Deploy `aws/template.yaml` via SAM with a developer-controlled CloudFormation execution role and artifact bucket, overriding **both** `OrganizerUserPoolId` and `OrganizerAppClientId` using *your* Cognito stack outputs. The owner's GitHub workflow is hard-bound to the owner's development stack/region and does **not** deploy to arbitrary accounts. Its `EnvironmentName=dev` deployment also relies on the owner's configured CloudFormation parameter history/defaults, so a new account must supply the Cognito parameters explicitly.
7. Retrieve the new application stack's `WebinarApiBaseUrl` output; populate your ignored `nextjs/.env.local` from your own account's Cognito and SAM outputs, then follow Step D.

Example *local* SAM deployment command **after** the prerequisites have been completed (placeholders must be replaced; do not run against the owner's existing stack):

```powershell
$Profile = 'YOUR_AWS_PROFILE'
$Region = 'us-east-1'
$AppStack = 'webinar-platform-dev'
$ArtifactBucket = 'YOUR_DEPLOYMENT_ARTIFACT_BUCKET'
$ExecutionRoleArn = 'arn:aws:iam::YOUR_12_DIGIT_ACCOUNT_ID:role/YOUR_CLOUDFORMATION_EXECUTION_ROLE'
$PoolId = 'YOUR_USER_POOL_ID_FROM_COGNITO_STACK'
$ClientId = 'YOUR_APP_CLIENT_ID_FROM_COGNITO_STACK'

sam build --template-file aws/template.yaml --region $Region
if ($LASTEXITCODE -ne 0) { throw 'SAM build failed.' }

sam deploy --template-file .aws-sam/build/template.yaml `
  --stack-name $AppStack --region $Region --profile $Profile `
  --s3-bucket $ArtifactBucket --role-arn $ExecutionRoleArn `
  --parameter-overrides EnvironmentName=dev OrganizerUserPoolId=$PoolId OrganizerAppClientId=$ClientId `
  --no-confirm-changeset --no-fail-on-empty-changeset
if ($LASTEXITCODE -ne 0) { throw 'SAM deployment failed.' }
```

The template's `EnvironmentName` naming convention currently expects the baseline development IAM role names and artifact permissions; make sure those exact baseline resources exist or adapt the infrastructure with an approved change. The deployment example is **not** evidence that a fresh-account bootstrap has been tested.

## Path C: production is not part of this branch

The production backend, production user pool and callbacks, production-grade approval controls and a production-compatible Next.js identity proxy are not provisioned here. The proxy currently accepts HTTPS API Gateway `/dev` URLs only. Do not assume the owner's existing Vercel production frontend has functional Cognito sign-in; it requires separately configured hosted callbacks and server runtime variables.

## Step D: verify the deployed authorization boundary

**Works with any correctly deployed development API**, not only the owner's historical API Gateway ID. Run the following from the repository root in VS Code PowerShell, substituting the profile, region and stack for the environment being tested. It retrieves the API URL from CloudFormation rather than hardcoding the physical API ID.

```powershell
$Profile = 'YOUR_AWS_PROFILE'        # Owner: webinar-dev
$Region = 'us-east-1'
$AppStack = 'YOUR_DEPLOYED_STACK_NAME' # Owner: webinar-platform-dev

$ApiBase = aws cloudformation describe-stacks `
  --stack-name $AppStack --region $Region --profile $Profile `
  --query "Stacks[0].Outputs[?OutputKey=='WebinarApiBaseUrl'].OutputValue | [0]" `
  --output text
if ($LASTEXITCODE -ne 0 -or -not $ApiBase -or $ApiBase -eq 'None') {
  throw 'WebinarApiBaseUrl output not found. Confirm stack deployment and name.'
}
Write-Host "Set NEXT_PUBLIC_API_BASE_URL=$ApiBase in nextjs/.env.local"

# Node.js 24 is already a project prerequisite; no bearer token required.
$env:WEBINAR_API_TEST_BASE = $ApiBase
@'
const base = process.env.WEBINAR_API_TEST_BASE;
const [privateResponse, healthResponse] = await Promise.all([
  fetch(`${base}/organizer/me`, { redirect: 'manual' }),
  fetch(`${base}/health`, { redirect: 'manual' }),
]);
console.log(`AWS organizer endpoint, no token: ${privateResponse.status} (expected 401)`);
console.log(`AWS public health endpoint: ${healthResponse.status} (expected 200)`);
if (privateResponse.status !== 401 || healthResponse.status !== 200) process.exitCode = 1;
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw 'One or more AWS endpoint checks failed.' }
```

Then set the actual `NEXT_PUBLIC_API_BASE_URL` value in **ignored** `nextjs/.env.local` along with the Cognito configuration for that same AWS environment. Restart `npm --prefix nextjs run dev` after changing environment variables. Check the following in a browser:

| Check | Expected | Why |
|---|---|---|
| Signed-in organizer: `http://localhost:3000/api/organizer/backend-identity` | HTTP **200** with `subject`, `username`, `role: "organizer"`, `environment: "dev"` | Verifies the Next.js proxy forwarded a verified access token to the AWS-protected route. |
| Private window, same local URL, no session | HTTP **401** | Verifies the local Next.js session boundary. |
| AWS `/organizer/me` with no Authorization header | HTTP **401** | Verifies API Gateway rejects unauthenticated access. |
| AWS `/health` | HTTP **200** and healthy JSON | Confirms the public route remains accessible. |

**Privacy:** Never paste access tokens, cookies, OAuth codes, MFA secrets, or authorization headers into GitHub or reports. Use only status codes and sanitized responses in verification evidence. Do not disable API Gateway authorization to make a test pass.


## Organizer webinar management API

For `GET /organizer/webinars`, `POST /organizer/webinars`, and `PATCH /organizer/webinars/{id}`, see [Webinar management API â€” IAM and deployment reproducibility](webinar-management-api-iam-reproducibility.md). That guide records the organizer-webinars Lambda execution role, the scoped CloudFormation permissions, the verified SAM artifact bucket and deployment role, and the successful live revision-conflict checks. The identity-only `/organizer/me` instructions in this document remain applicable.

## Repository file inventory and scope

- Backend: `aws/functions/organizer-identity/index.mjs`, `index.test.mjs`, `aws/template.yaml`.
- Dedicated IAM templates: `aws/infrastructure/iam/organizer-identity-role-trust-policy.json`, `organizer-identity-execution-policy.json`; CloudFormation permissions: `aws/infrastructure/iam/cloudformation-execution-policy.json`.
- Organizer browser-to-AWS proxy: `nextjs/app/api/organizer/backend-identity/route.ts`.
- Cognito provisioning for **new** accounts: `aws/infrastructure/cognito-standalone.yaml`.
- `scripts/qa/apply-branch04-organizer-sam.ps1` was a one-time patch for the initial branch. **Do not rerun against the already updated template.**

## Deferred work and cleanup cautions

- Fresh-account IAM bootstrap, policies, GitHub OIDC trust and artifact storage are not packaged as one automated bootstrap. Instructions exist, but an independent clean-account deployment has **not** been acceptance-tested.
- A true infrastructure-changing rollout and rollback exercise is deferred, even though the owner's latest AWS deployment workflow passed.
- Cognito Essentials, CloudWatch and other AWS services may incur costs. Cognito and DynamoDB retention/deletion protection can leave billable resources after stack deletion. Review before cleanup.
