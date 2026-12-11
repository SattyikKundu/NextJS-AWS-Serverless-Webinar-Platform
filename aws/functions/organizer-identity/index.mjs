/**
 * Return the authenticated organizer identity from API Gateway's Cognito authorizer.
 * API Gateway validates Cognito access-token signatures, issuer, expiry and OAuth scope.
 * This Lambda additionally enforces our application's organizer group and app-client boundary.
 * Never trust request body, query parameters, or client-supplied identity headers.
 */
const ALLOWED_SCOPE = 'webinar-platform-api/organizer';
const ORGANIZER_GROUP = 'organizers';

// Normalize API Gateway's Cognito groups claim without treating arbitrary substrings as groups.
function groupNames(value) {
  if (Array.isArray(value)) return value.filter((part) => typeof part === 'string');
  if (typeof value !== 'string') return [];
  const input = value.trim();
  if (!input) return [];
  if (input.startsWith('[') && input.endsWith(']')) {
    try {
      const parsed = JSON.parse(input);
      if (Array.isArray(parsed)) return parsed.filter((part) => typeof part === 'string');
    } catch { /* API Gateway sometimes supplies an unquoted bracket-list string. */ }
    return input.slice(1, -1).split(',').map((part) => part.trim()).filter(Boolean);
  }
  return [input];
}

// Return a small consistent response with no-store to avoid caching organizer identity.
function respond(statusCode, data) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(data),
  };
}

export const handler = async (event) => {
  // Identity can be trusted only from the verified API Gateway authorizer context.
  const claims = event?.requestContext?.authorizer?.claims;
  if (!claims || typeof claims !== 'object') {
    return respond(401, { error: 'Unauthorized' });
  }

  // Enforce token type, expected Cognito client, OAuth scope and organizer group.
  const expectedClientId = process.env.COGNITO_CLIENT_ID;
  const validClient = typeof expectedClientId === 'string' && expectedClientId.length > 0;
  const scopes = typeof claims.scope === 'string' ? claims.scope.split(/\s+/) : [];
  const authorized = validClient && claims.token_use === 'access' &&
    claims.client_id === expectedClientId && scopes.includes(ALLOWED_SCOPE) &&
    groupNames(claims['cognito:groups']).includes(ORGANIZER_GROUP) &&
    typeof claims.sub === 'string' && claims.sub.length > 0;

  if (!authorized) return respond(403, { error: 'Forbidden' });

  // Do not expose the access token, email, or full authorizer claims in responses/logs.
  return respond(200, {
    subject: claims.sub,
    username: typeof claims.username === 'string' ? claims.username : claims.sub,
    role: 'organizer',
    environment: process.env.ENVIRONMENT_NAME || 'unknown',
  });
};

export { groupNames };
