# Public registration API — IAM and deployment reproducibility (Branch 08)

This guide describes the **actual Branch 08 source configuration** and known development deployment. It is not a claim that a fresh AWS account has been fully acceptance-tested. Refer to `aws/template.yaml` for authoritative resource creation, and to `docs/infrastructure/aws-deployment-guide.md`, `cognito-reproducibility.md`, and `webinar-management-api-iam-reproducibility.md` for earlier bootstrap steps.

## Role and policy inventory

| Role | Provisioning | Trust and policy source |
| --- | --- | --- |
| Developer IAM identity | Manual bootstrap | `aws/infrastructure/iam/developer-iam-policy.json`; ensure authorization to deploy/pass the CloudFormation execution role |
| CloudFormation execution role | Manual bootstrap | `cloudformation-role-trust-policy.json` and **updated** `cloudformation-execution-policy.json` |
| GitHub OIDC deployment role | Manual bootstrap | `github-deployment-role-trust-policy.json` and `github-deployment-policy.json`; configure GitHub variables |
| Health, organizer identity, organizer webinars, public catalog execution roles | Earlier application bootstrap | Their corresponding `*-execution-policy.json` and `*-role-trust-policy.json`; see prior deployment guides |
| **Public registration Lambda execution role** | **Created automatically by SAM** | `PublicRegistrationRole` in `aws/template.yaml`; `public-registration-*.json` are reference equivalents **not separate bootstrap inputs** |

The IAM templates contain `<AWS_ACCOUNT_ID>` and other placeholders. Replace these only in copies used for provisioning, not in the committed reusable files. The `deployed-snapshots/` directory records historical account state and is not a provisioning source. The consolidated CloudFormation execution policy includes Branch 08 Lambda management, IAM role creation/update/deletion and pass-role permissions, and log group management. Do **not** blindly attach equivalent inline policies a second time. Review the complete policy against your security requirements before applying it in a new account.

## Registration digest secret

The registration Lambda reads an existing AWS Secrets Manager secret using `secretsmanager:GetSecretValue`; the SAM template **does not create the secret**. Create a high-entropy, stable secret with a `SecretString` of at least 32 UTF-8 bytes in the target account/region. The development secret is named `webinar-platform/dev/registration-digest-key`. Do not commit the secret value or expose it in logs. Preserve the secret between deployments: rotating without migration changes HMAC identifiers and can affect duplicate detection.

The ARN must be passed to the SAM parameter `RegistrationDigestSecretArn`. For an existing environment, retrieve the ARN without printing its value:

```powershell
$env:AWS_PROFILE = 'webinar-dev'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$SecretArn = aws secretsmanager describe-secret --secret-id 'webinar-platform/dev/registration-digest-key' --query ARN --output text
if ($LASTEXITCODE -ne 0 -or -not $SecretArn) { throw 'Secret ARN lookup failed.' }
```

## Manual development deployment

Use the existing SAM artifact bucket, CloudFormation role, and Cognito identifiers for your account. **Do not use the example development identifiers for a different AWS account.** From the repository root, after the preceding secret lookup:

```powershell
npm --prefix aws ci
npm --prefix aws test
sam validate --lint --template-file aws/template.yaml --region us-east-1 --profile webinar-dev
sam build --template-file aws/template.yaml
sam deploy --template-file .aws-sam/build/template.yaml `
  --stack-name webinar-platform-dev --profile webinar-dev --region us-east-1 `
  --s3-bucket webinar-platform-dev-artifacts-612120247054 `
  --role-arn arn:aws:iam::612120247054:role/webinar-platform-dev-cloudformation-role `
  --capabilities CAPABILITY_NAMED_IAM `
  --parameter-overrides EnvironmentName=dev RegistrationDigestSecretArn=$SecretArn OrganizerUserPoolId=us-east-1_CICBlgTYu OrganizerAppClientId=5c59c64pfcinr3vmltmntje8i2 `
  --confirm-changeset --no-fail-on-empty-changeset
```

**Important:** The above is a reproducibility reference, not a request to redeploy the already verified development stack. The registration Lambda role is named (`RoleName`), so `CAPABILITY_NAMED_IAM` is appropriate. Verify any other existing stack parameters before updating an established deployment. Do not run an unrelated no-change deployment merely to finish Branch 08.

## GitHub Actions deployment requirement

`.github/workflows/deploy-aws-dev.yml` now passes the mandatory `RegistrationDigestSecretArn` parameter. Before running this workflow, set the GitHub Actions **repository variable** `AWS_DEV_REGISTRATION_DIGEST_SECRET_ARN` to the existing development secret **ARN only** (not the secret value). The workflow's fixed development account, bucket, region, and OIDC role restrictions remain unchanged. This workflow has **not yet been live-tested with the new variable**, so verify the workflow on `main` after merging before claiming CI/CD deployment acceptance for Branch 08. GitHub Actions only deploys from `main` on manual dispatch.

## Live acceptance already completed

- CloudFormation stack `webinar-platform-dev` reached `UPDATE_COMPLETE`.
- Public catalog returned the published test webinar.
- First and repeated `POST /api/registrations` both returned HTTP 202.
- Available seats decreased from 5 to 4, demonstrating one reservation despite duplicate submission.
- 49 backend tests passed; SAM validation and build succeeded.

## Remaining limitations

This branch does not include public registration UI, cancellation/capacity release, email notifications, or a fresh-account end-to-end bootstrap test. The published smoke-test webinar and synthetic attendee remain in the development data unless deliberately cleaned up later. Avoid deleting data from the permanent tables without a documented cleanup procedure.
