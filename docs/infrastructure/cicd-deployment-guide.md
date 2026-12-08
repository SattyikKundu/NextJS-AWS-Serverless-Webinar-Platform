# CI/CD and Deployment Environments

## 1. Continuous integration

`.github/workflows/ci.yml` validates pushes to main and feature branches, pull requests targeting main, and manual runs. Independent Ubuntu jobs use Node.js 24 and lockfile-based npm installations.

| Required check | Validation |
|---|---|
| Next.js quality checks | ESLint, route type generation, TypeScript, production build |
| AWS backend and SAM checks | Unit tests, SAM lint validation, native SAM build |

CI uses read-only repository permissions without AWS credentials. The temporary DynamoDB learning script is excluded. Network access is required for npm, SAM installation and Google fonts. Push and pull request runs can coexist; obsolete runs for the same event and ref are cancelled.

## 2. Integration and promotion

Develop on feature branches, commit reviewed changes, push, and open a pull request targeting main. Both named CI checks must pass and the branch must be current. Resolve review conversations before merging. Main requires pull requests, including for administrators; force pushes and deletion are disabled. No independent reviewer is required for this solo portfolio. Preserve descriptive merge commits. Review Vercel previews before merging; Vercel is not a required GitHub status check.

## 3. AWS development deployment

The workflow `.github/workflows/deploy-aws-dev.yml` is manually dispatched from main after integration. It validates frontend and backend code, audits npm dependencies, builds SAM and transfers the validated build artifact to a separate deployment job. The deployment job validates the target, obtains temporary AWS credentials using OIDC, deploys through the existing CloudFormation execution role and checks the stack and public health endpoint. An empty change set is accepted.

| Repository Actions variable | Expected value or convention |
|---|---|
| AWS_REGION | us-east-1 |
| AWS_ACCOUNT_ID | Development AWS account ID |
| AWS_DEV_DEPLOYMENT_ROLE_ARN | ARN of webinar-platform-dev-github-deployment-role |
| AWS_DEV_CLOUDFORMATION_ROLE_ARN | ARN of webinar-platform-dev-cloudformation-role |
| AWS_DEV_ARTIFACT_BUCKET | webinar-platform-dev-artifacts-<AWS_ACCOUNT_ID> |
| AWS_DEV_STACK_NAME | webinar-platform-dev |
| AWS_DEV_ARTIFACT_PREFIX | webinar-platform/dev |

Use the existing IAM templates under `aws/infrastructure/iam/`. Substitute the account placeholder when applying policies. The GitHub deployment role permits scoped artifact access, development stack changes and passing the designated CloudFormation role. It does not require static AWS keys in GitHub. The execution role performs infrastructure changes on its behalf. The manual AWS deployment guide remains the reference for bootstrap and local deployments.

### OIDC trust

The issuer is `https://token.actions.githubusercontent.com` and audience is `sts.amazonaws.com`. The trust policy uses exact equality against the immutable subject:

`repo:SattyikKundu@40326941/NextJS-AWS-Serverless-Webinar-Platform@1465048489:ref:refs/heads/main`

The initial name-only subject failed STS authorization. Correcting it to include immutable owner and repository IDs resolved the failure. Temporary feature-branch trust, push trigger and token diagnostics were removed. Do not attach a GitHub environment to the development job without explicitly redesigning its subject and trust conditions. Never log raw tokens or broaden trust to resolve a mismatch.

## 4. Vercel hosting

Use the native GitHub integration for `next-js-aws-serverless-webinar-platform`, root `nextjs`, Next.js preset, Node.js 24.x, default build/install/output settings and production branch `main`. Feature branches generate previews through Vercel independently of GitHub CI. The production frontend domain is https://next-js-aws-serverless-webinar-plat.vercel.app/.

| Variable | Local development | Preview | Production |
|---|---|---|---|
| NEXT_PUBLIC_API_BASE_URL | Development API when needed | Development API base URL | Deferred |
| NEXT_PUBLIC_AWS_REGION | us-east-1 when needed | us-east-1 | Deferred |
| NEXT_PUBLIC_WORDPRESS_SITE_URL | Deferred | Deferred | Deferred |
| NEXT_PUBLIC_COGNITO_USER_POOL_ID | Deferred | Deferred | Deferred |
| NEXT_PUBLIC_COGNITO_CLIENT_ID | Deferred | Deferred | Deferred |

This table specifies intended configuration. The unused WordPress and Cognito variables have been removed, and the two AWS variables are assigned exclusively to Preview. Their actual values remain subject to confirmation.Environment changes apply to subsequent deployments. NEXT_PUBLIC variables are public browser configuration, never secrets. Do not put AWS credentials in Vercel. Keep the local example file as a configuration contract.

## 5. Production boundary

The GitHub `production` environment permits only main. It is reserved for a future AWS production workflow; no production AWS resources, production credentials or reviewer approval gate are established by this branch. Administrator bypass remains available for that environment. Vercel production hosting currently serves the frontend foundation and must not be wired to the development API. GitHub environment restrictions do not control Vercel's native deployments. Before production backend promotion, establish separate resources, roles, variables, approval controls and operational acceptance.

## 6. Verification and recovery

After merging, confirm CI and Vercel production deployment, then manually run Deploy AWS development on main. Inspect both workflow jobs, artifact integrity, assumed-role identity, SAM result, stack status and health response. Confirm feature branches cannot deploy. The upgraded action versions must be exercised in this run; major tags remain mutable and SHA pinning is deferred.

For an OIDC denial, compare the actual issuer, audience and subject against trust and check the target role ARN. Do not add broad STS permissions. For a failed SAM deployment, inspect CloudFormation events and distinguish rollback from an empty change set. Do not delete retained DynamoDB tables to recover a deployment. For a regression, revert the offending change through a reviewed pull request and deploy the known-good source; inspect data compatibility before reverting infrastructure. For a frontend regression, use Vercel's previous compatible deployment or revert through Git, then reconcile the source. Verify health and relevant application behavior after recovery. Rollback execution is not yet verified.

## 7. Evidence

See `cicd-verification.md` for recorded results and outstanding acceptance checks. Keep account-specific evidence and secrets out of the public repository. Use consolidated CLI reports for review and inspect their contents before sharing.
