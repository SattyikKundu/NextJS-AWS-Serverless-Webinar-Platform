// Cognito JWT validation requires a cryptographic signature, issuer and audience check.
import 'server-only';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { authConfig } from './config';

export interface OrganizerIdentity {
  subject: string;
  username: string;
}

// Reuse remote JWKS client to avoid fetching key material for every request.
const jwksByIssuer = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function jwksFor(issuer: string) {
  let jwks = jwksByIssuer.get(issuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
    jwksByIssuer.set(issuer, jwks);
  }
  return jwks;
}

// Require both OAuth API scope and explicit membership in organizer group.
export async function verifyOrganizerAccessToken(token: string): Promise<OrganizerIdentity> {
  const cfg = authConfig();
  const { payload } = await jwtVerify(token, jwksFor(cfg.issuer), {
    issuer: cfg.issuer,
    algorithms: ['RS256'],
  });
  if (payload.token_use !== 'access' || payload.client_id !== cfg.clientId) {
    throw new Error('Invalid Cognito token type or client');
  }
  const scopes = typeof payload.scope === 'string' ? payload.scope.split(/\s+/) : [];
  const groups = payload['cognito:groups'];
  if (!scopes.includes('webinar-platform-api/organizer') || !Array.isArray(groups) ||
      !groups.includes('organizers')) {
    throw new Error('Organizer access is not authorized');
  }
  if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('Missing token subject');
  return { subject: payload.sub, username: String(payload.username ?? payload.sub) };
}

// Verify ID token separately; it's NOT used to authorize API operations.
export async function verifyIdToken(token: string): Promise<JWTPayload> {
  const cfg = authConfig();
  const { payload } = await jwtVerify(token, jwksFor(cfg.issuer), {
    issuer: cfg.issuer,
    audience: cfg.clientId,
    algorithms: ['RS256'],
  });
  if (payload.token_use !== 'id') throw new Error('Invalid ID token');
  return payload;
}
