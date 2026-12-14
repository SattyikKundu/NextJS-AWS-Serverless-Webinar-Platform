# feature/cognito-auth — organizer authentication and protected identity verification

**Evidence date:** December 11, 2026. This document records verified observations separately from tests not yet performed. Earlier CI/CD checks are preserved in [Branch 03 CI/CD verification](cicd-verification.md), without rewriting their historical evidence.

| Activity | Observation | Status |
|---|---|---|
| Cognito organizer login and TOTP MFA | Manual local login, MFA enrollment, dashboard and logout demonstrated by repository maintainer | Passed locally |
| Organizer group authorization | Initial group omission found and corrected; dashboard login worked afterward | Passed locally |
| Next.js 16 runtime auth | Dashboard request-time `connection()` boundary verified interactively | Passed locally |
| Backend unit tests | 22 tests passed, 0 failed (maintainer console output) | Passed |
| SAM lint | `aws/template.yaml` valid SAM template (maintainer console output) | Passed |
| Next.js local production build | Next.js 16.4.6 build completed locally (maintainer console output) | Passed |
| Feature integration | PR #2 merged to `main` at commit `67367f4` | Passed |
| AWS development deployment | [Workflow 48777794810](https://github.com/SattyikKundu/NextJS-AWS-Serverless-Webinar-Platform/actions/runs/48777794810) completed successfully on `main` | Passed |
| Protected browser-to-API identity response | Signed-in local Next.js `/api/organizer/backend-identity` expected HTTP 200 | **Not yet evidenced** |
| Unauthenticated local request | Private-window Next.js identity route expected HTTP 401 | **Not yet evidenced** |
| AWS no-token protected route | `/dev/organizer/me` expected HTTP 401 | **Not yet evidenced** |
| Public health after feature/cognito-auth | `/dev/health` expected HTTP 200 | **Not separately evidenced in this record** |
| Independent fresh-account bootstrap | End-to-end deployment and acceptance in another AWS account | Not tested; manual prerequisites remain |
| Infrastructure-changing rollback | Change/rollback recovery exercise | Deferred |
| Hosted Vercel Cognito sign-in / production AWS auth | Production callback/configuration and production backend | Not implemented or validated |

Run the short, token-free [Step D verification](organizer-api-deployment.md#step-d-verify-the-deployed-authorization-boundary) before marking feature/cognito-auth acceptance complete. Record status codes only, never actual JWTs, cookies, authorization codes or MFA secrets.
