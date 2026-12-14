# Webinar management API — IAM and deployment reproducibility

Applies to `feature/webinar-management-api` and subsequent development using the same AWS SAM stack. This is a documented **manual IAM bootstrap plus SAM deployment**, not a validated one-command fresh-account installer.

## Source of truth and evidence

- `aws/template.yaml` defines application infrastructure, including the organizer-webinars Lambda and its dedicated execution role ARN.
- `aws/infrastructure/iam/*.json` contains portable IAM policy and trust templates. Replace `<AWS_ACCOUNT_ID>` and environment-specific values before using them.
- `aws/infrastructure/iam/deployed-snapshots/` contains read-only **observations** of the owner's deployed roles, using `.inline.`, `.managed.`, and `.trust.json` naming. These are not bootstrap inputs and must not be blindly applied to another account.
- `scripts/local-setup/capture-webinar-management-iam.ps1` refreshes the snapshots only. It must **not** overwrite this maintained guide.

## Required IAM roles and policies

| Role | Canonical template / source | Deployed arrangement |
|---|---|---|
| `webinar-platform-dev-cloudformation-role` | `cloudformation-role-trust-policy.json` and `cloudformation-execution-policy.json` | Customer-managed CloudFormation policy **plus three historical inline additions** |
| `webinar-platform-dev-github-deployment-role` | `github-deployment-role-trust-policy.json` and `github-deployment-policy.json` | Customer-managed GitHub deployment policy |
| `webinar-platform-dev-health-role` | `health-role-trust-policy.json` and `health-execution-policy.json` | Customer-managed health policy |
| `webinar-platform-dev-organizer-identity-role` | `organizer-identity-role-trust-policy.json` and `organizer-identity-execution-policy.json` | Customer-managed organizer identity policy |
| `webinar-platform-dev-organizer-webinars-role` | `organizer-webinars-role-trust-policy.json` and `organizer-webinars-execution-policy.json` | Inline `WebinarManagementDynamoDBAndLogs` in the owner's current account |

For a **new** environment, the canonical CloudFormation execution policy incorporates the necessary permissions previously added through `ManageOrganizerWebinarsLambda`, `PassOrganizerWebinarsLambdaRole`, and the organizer-webinars log-group portion of `WebinarSAMArtifactsAndLogGroupManagement`. **Do not attach those inline policies again if the consolidated managed policy already grants the same actions.** The current owner's live role may still have the separate inline policies; this documentation change does not modify live IAM.

The historical `WebinarSAMArtifactsAndLogGroupManagement` inline policy also grants `s3:GetObject` on an AWS SAM CLI-managed bucket. The canonical policy instead grants artifact reads on the dedicated `webinar-platform-dev-artifacts-<AWS_ACCOUNT_ID>` bucket, used by the verified deployment. `logs:DescribeLogGroups` remains a separate account-level statement in the canonical policy; other organizer log-group actions are scoped to its log group.

The organizer-webinars execution role needs only the webinars table operations (`GetItem`, `PutItem`, `UpdateItem`, `Scan`) and writes to its CloudWatch log stream, as described in `organizer-webinars-execution-policy.json`. Keep the organizer-identity role separate and without DynamoDB permissions.

**Provisioning sequence for a new account:** Create the required Cognito resources (see `cognito-reproducibility.md`); create the private deployment bucket; create IAM roles from the trust templates; create and attach the canonical customer-managed policies (or an equivalent inline policy for the organizer-webinars runtime role); ensure the deploying principal can upload artifacts, create/execute the stack changeset and pass the CloudFormation role; then build/deploy SAM. This sequence requires account-specific substitutions and has not been independently acceptance-tested in a clean account.

## Verified Windows development deployment

Run from the **repository root** in VS Code PowerShell, with AWS CLI and SAM CLI installed and an existing `webinar-dev` profile. The explicit bucket and role are important; do not substitute `--resolve-s3` for this existing environment.

```powershell
$SamRoot = Join-Path $env:LOCALAPPDATA 'WebinarSAM'
$BuildDir = Join-Path $SamRoot 'build'
$CacheDir = Join-Path $SamRoot 'cache'
$Template = Join-Path $BuildDir 'template.yaml'

sam build --template-file aws/template.yaml --no-cached --build-dir $BuildDir --cache-dir $CacheDir
if ($LASTEXITCODE -ne 0) { throw 'SAM build failed.' }

sam deploy `
  --template-file $Template `
  --stack-name webinar-platform-dev `
  --profile webinar-dev `
  --region us-east-1 `
  --s3-bucket webinar-platform-dev-artifacts-612120247054 `
  --role-arn arn:aws:iam::612120247054:role/webinar-platform-dev-cloudformation-role `
  --capabilities CAPABILITY_IAM `
  --parameter-overrides EnvironmentName=dev OrganizerUserPoolId=us-east-1_CICBlgTYu OrganizerAppClientId=5c59c64pfcinr3vmltmntje8i2 `
  --confirm-changeset `
  --no-fail-on-empty-changeset
if ($LASTEXITCODE -ne 0) { throw 'SAM deployment failed.' }
```

Inspect the changeset before approving it. In the verified December 14, 2026 deployment, CloudFormation reached `UPDATE_COMPLETE` and the organizer-webinars Lambda was updated successfully. The authenticated PATCH test advanced revision 1 to 2, stale revision returned HTTP 409, and the updated webinar appeared in GET `/organizer/webinars`.

For the **GitHub OIDC deployment role**, artifact permissions in `github-deployment-policy.json` are limited to `webinar-platform/dev/*`. Keep the GitHub workflow's artifact prefix consistent with that policy; the local command above is a separate owner-profile deployment and should not be used as proof that GitHub can upload objects outside that prefix.

## Reproducibility and security checks

1. Validate the JSON templates and confirm all `<AWS_ACCOUNT_ID>` placeholders have been replaced in policies actually submitted to AWS.
2. Confirm each role trust relationship and its intended principal; do not copy the owner's GitHub OIDC subject into another repository.
3. Confirm the CloudFormation execution role can read the dedicated artifact bucket, manage the three application Lambda functions and their log groups, manage the SAM REST API, and pass only the designated Lambda roles.
4. Verify the organizer-webinars Lambda can update only the intended webinars table and write its own logs.
5. Run `scripts/local-setup/capture-webinar-management-iam.ps1` for a read-only deployed snapshot; review diffs before committing.
6. Validate SAM and application tests, then repeat live API authorization and revision-conflict checks in the target environment.

**Security:** Never commit `.env` files, access tokens, cookies, client secrets, private keys, or AWS credentials. Account IDs and role ARNs in deployed snapshots identify the owner's development environment; use placeholders in reusable policy templates.
