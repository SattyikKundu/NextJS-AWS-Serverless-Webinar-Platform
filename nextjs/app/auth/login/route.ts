import { connection } from 'next/server';
// Generate PKCE state and redirect the browser to Cognito managed login.
import { NextResponse } from 'next/server';
import { authConfig } from '@/lib/auth/config';
import { cookieBase, stateCookieName, verifierCookieName } from '@/lib/auth/session';
import { createPkce } from '@/lib/auth/pkce.mjs';


export async function GET() {
  // Authentication must run during an actual request.
  await connection();
  const cfg = authConfig();
  const { verifier, challenge, state } = createPkce();
  const url = new URL('/oauth2/authorize', cfg.domain);
  url.search = new URLSearchParams({ response_type: 'code', client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri, scope: cfg.scope, state,
    code_challenge_method: 'S256', code_challenge: challenge }).toString();
  const response = NextResponse.redirect(url, { status: 302 });
  const options = { ...cookieBase(cfg.origin), maxAge: 300 };
  response.cookies.set(stateCookieName, state, options);
  response.cookies.set(verifierCookieName, verifier, options);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
