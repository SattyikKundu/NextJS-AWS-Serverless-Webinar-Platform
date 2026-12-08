# CI/CD Verification Record

## Scope and evidence date

Branch 03 (`feature/cicd-environments`), evidence reviewed December 8, 2026. This record covers the development deployment and frontend hosting foundation, not complete webinar functionality. The consolidated CLI report was generated at 04:24:54 EST. Final integration is pending.

## Recorded results

| Check | Result |
|---|---|
| Continuous Integration | Successful frontend and backend jobs; prior evidence includes 14 passing backend tests and SAM validation/build |
| Automated AWS deployment | Successful runs 47820075352 and 47954306401 |
| Artifact integrity | SHA-256 verification passed in reviewed deployment log |
| OIDC authentication | Successful after immutable subject correction |
| SAM deployment | Successful no-change deployment; existing stack up to date |
| CloudFormation and API | UPDATE_COMPLETE and healthy development response |
| Permanent AWS trust | Main-only immutable subject verified |
| Repository trust template | Matching subject and account placeholder verified in prior local diff |
| Temporary diagnostics and trigger | Removed in reviewed local diff |
| Main branch protection | Pull requests, two required CI checks, current branch, conversation resolution, administrator enforcement; force pushes and deletions disabled |
| GitHub production environment | Main-only branch policy; no reviewer approval rule, administrator bypass enabled |
| Vercel project | Correct Git repository, nextjs root, Next.js preset, Node.js 24.x, main production branch |
| Initial Vercel production deployment | Ready; build 28 seconds |
| Preview environment | AWS API and region names assigned to Preview; actual values not independently verified |

## Authentication incident

Initial deployment failed at STS AssumeRoleWithWebIdentity. Diagnostic claims showed immutable owner and repository IDs absent from the original trust policy. Updating the exact subject resolved the failure without broadening deployment permissions. The permanent trust now authorizes main only. The original successful deployment runs predate the final action upgrades and main-only workflow cleanup.

## Pending final acceptance

- Confirm the intended AWS Preview variable values. Removal of premature WordPress and Cognito variables and Preview-only assignment of the AWS variables have been verified.
- Commit final workflow, trust template and documentation changes.
- Verify feature-branch CI and Vercel preview, then merge through protected main.
- Verify main CI and Vercel production deployment.
- Dispatch the permanent AWS workflow on main and verify upgraded actions, OIDC, SAM and health checks.
- Record final run identifiers and results after execution.

## Deferred verification and limitations

No infrastructure-changing automated deployment or rollback has yet been demonstrated. AWS production infrastructure and production approval enforcement are deferred. Vercel production is frontend hosting only. Vercel native deployment is independent of CI. Action version tags are not immutable SHA pins. The consolidated report contains harmless PowerShell stderr wrappers around successful CLI output; environment variable values are not established by its truncated metadata. These limitations must not be interpreted as completed production acceptance.
