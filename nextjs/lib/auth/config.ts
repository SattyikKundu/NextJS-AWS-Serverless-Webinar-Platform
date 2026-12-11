// This module is only imported in server-side route handlers/server components.
import 'server-only';

// Validate deployment configuration at point it's used.
function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

export function authConfig() {
  const poolId = required('COGNITO_USER_POOL_ID');
  const clientId = required('COGNITO_CLIENT_ID');
  const domain = required('COGNITO_DOMAIN');
  const appOrigin = required('APP_ORIGIN');
  const region = required('COGNITO_AWS_REGION');
  // Reject malformed pool IDs, scheme/path injection and wrong-region configuration.
  if (!/^([a-z]{2}-[a-z]+-\d)_[-A-Za-z0-9]+$/.test(poolId) || !poolId.startsWith(`${region}_`)) {
    throw new Error('Cognito pool ID does not match the configured region');
  }
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${poolId}`;
  const hostname = `${domain.replace(/^https:\/\//, '').replace(/\/$/, '')}`;
  if (!/^[a-z0-9-]+\.auth\.[a-z0-9-]+\.amazoncognito\.com$/.test(hostname)) {
    throw new Error('COGNITO_DOMAIN must be an AWS Cognito managed-login host');
  }
  const origin = new URL(appOrigin);
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
      !(origin.protocol === 'https:' || (origin.protocol === 'http:' && origin.hostname === 'localhost'))) {
    throw new Error('APP_ORIGIN must be a HTTPS origin (or http://localhost:3000)');
  }
  return {
    poolId, clientId, issuer, origin: origin.origin,
    domain: `https://${hostname}`,
    redirectUri: `${origin.origin}/auth/callback`,
    logoutUri: `${origin.origin}/`,
    scope: 'openid email webinar-platform-api/organizer',
  };
}
