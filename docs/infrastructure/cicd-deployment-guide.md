# CI/CD and Deployment Environments

## 1. Continuous integration baseline

The workflow at `.github/workflows/ci.yml` validates pushes to main and feature branches, pull requests targeting main, and manual runs. It uses two independent Ubuntu jobs with Node.js 24 and lockfile-based npm installations.

| Job | Checks |
|---|---|
| Next.js quality checks | ESLint, route type generation, TypeScript, production build |
| AWS backend and SAM checks | Unit tests, SAM lint validation, native SAM build |

CI grants read-only repository access and does not request OIDC tokens, AWS credentials, deployment permissions, or live database access. The temporary DynamoDB learning-table script is not part of CI.

## 2. Execution and acceptance

Push the workflow on the implementation branch and inspect both jobs in the GitHub Actions tab. Both jobs must succeed before integration. Pull-request and push events may produce separate runs. Obsolete runs for the same event and ref are cancelled.

The existing Next.js layout downloads Google fonts during its build; network availability is therefore a build prerequisite. SAM CLI installation and npm dependency retrieval also require network access. Action major-version tags are used initially; immutable action SHA pinning is a subsequent hardening task.

## 3. Deployment boundary

This package does not deploy to AWS or Vercel. GitHub OIDC, scoped deployment authorization, environment variables, promotion safeguards and rollback procedures will be documented as those capabilities are implemented. The existing AWS development deployment guide remains authoritative for manual deployments.
