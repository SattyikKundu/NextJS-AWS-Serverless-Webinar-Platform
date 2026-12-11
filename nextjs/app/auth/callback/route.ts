import { connection } from 'next/server';
// Server-side authorization-code exchange; do not reveal codes or tokens to browser JS.
import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { authConfig } from '@/lib/auth/config';
import { verifyIdToken, verifyOrganizerAccessToken } from '@/lib/auth/tokens';
import { accessCookieName, refreshCookieName, stateCookieName,
  verifierCookieName, cookieBase } from '@/lib/auth/session';


export async function GET(request: NextRequest) {
  // Authentication must run during an actual request.
  await connection();
  const cfg = authConfig();
  const response = NextResponse.redirect(new URL('/dashboard', cfg.origin), { status: 303 });
  const fail = () => {
    const rejected = NextResponse.redirect(new URL('/auth/error', cfg.origin), { status: 303 });
    rejected.cookies.delete(stateCookieName);
    rejected.cookies.delete(verifierCookieName);
    rejected.headers.set('Cache-Control', 'no-store');
    return rejected;
  };
  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');
  const savedState = request.cookies.get(stateCookieName)?.value;
  const verifier = request.cookies.get(verifierCookieName)?.value;
  if (!code || !state || !savedState || !verifier ||
      state.length !== savedState.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(savedState))) return fail();
  try {
    const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: cfg.clientId,
      code, redirect_uri: cfg.redirectUri, code_verifier: verifier });
    const exchange = await fetch(`${cfg.domain}/oauth2/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body, cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    if (!exchange.ok) return fail();
    const tokens: unknown = await exchange.json();
    if (!tokens || typeof tokens !== 'object') return fail();
    const t = tokens as Record<string, unknown>;
    if (typeof t.access_token !== 'string' || typeof t.id_token !== 'string') return fail();
    const id = await verifyIdToken(t.id_token);
    const user = await verifyOrganizerAccessToken(t.access_token);
    if (id.sub !== user.subject) return fail();
    const expirySeconds = typeof t.expires_in === 'number' ? Math.min(t.expires_in, 900) : 900;
    const base = cookieBase(cfg.origin);
    response.cookies.set(accessCookieName, t.access_token, { ...base, maxAge: expirySeconds });
    if (typeof t.refresh_token === 'string') {
      response.cookies.set(refreshCookieName, t.refresh_token, { ...base, maxAge: 86400 });
    }
    response.cookies.delete(stateCookieName);
    response.cookies.delete(verifierCookieName);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch { return fail(); }
}
