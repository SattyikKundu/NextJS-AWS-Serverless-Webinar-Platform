
import { connection } from 'next/server';
// Server-side authorization-code exchange; do not reveal codes or tokens to browser JS.
import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { authConfig } from '@/lib/auth/config';
import { verifyIdToken, verifyOrganizerAccessToken } from '@/lib/auth/tokens';
import {
  accessCookieName,
  refreshCookieName,
  stateCookieName,
  verifierCookieName,
  cookieBase,
} from '@/lib/auth/session';

export async function GET(request: NextRequest) {
  // Authentication must run during an actual request.
  await connection();

  // Load the server-side Cognito configuration.
  const cfg = authConfig();

  // Prepare the successful authentication redirect.
  const response = NextResponse.redirect(
    new URL('/dashboard', cfg.origin),
    { status: 303 }
  );

  // Redirect failed authentication attempts without exposing credentials.
  const fail = (reason: string) => {
    // Use a fixed allowlist of diagnostic reasons.
    const allowedReasons = [
      'invalid_callback',
      'token_exchange_failed',
      'invalid_token_response',
      'authorization_failed',
      'unexpected_error',
    ];

    // Prevent arbitrary error details from appearing in the URL.
    const safeReason = allowedReasons.includes(reason)
      ? reason
      : 'unexpected_error';

    // Construct the error-page URL.
    const errorUrl = new URL('/auth/error', cfg.origin);
    errorUrl.searchParams.set('reason', safeReason);

    // Redirect the browser to the application's error page.
    const rejected = NextResponse.redirect(errorUrl, {
      status: 303,
    });

    // Remove temporary OAuth state and PKCE cookies.
    rejected.cookies.delete(stateCookieName);
    rejected.cookies.delete(verifierCookieName);

    // Prevent authentication responses from being cached.
    rejected.headers.set('Cache-Control', 'no-store');

    return rejected;
  };

  // Extract the authorization code and state returned by Cognito.
  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');

  // Retrieve the original OAuth state and PKCE verifier from cookies.
  const savedState = request.cookies.get(stateCookieName)?.value;
  const verifier = request.cookies.get(verifierCookieName)?.value;

  // Reject missing or mismatched OAuth parameters before exchanging the code.
  if (
    !code ||
    !state ||
    !savedState ||
    !verifier ||
    state.length !== savedState.length ||
    !timingSafeEqual(Buffer.from(state), Buffer.from(savedState))
  ) {
    return fail('invalid_callback');
  }

  try {
    // Prepare the authorization-code exchange using the saved PKCE verifier.
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: cfg.clientId,
      code,
      redirect_uri: cfg.redirectUri,
      code_verifier: verifier,
    });

    // Exchange the authorization code for Cognito tokens on the server.
    const exchange = await fetch(`${cfg.domain}/oauth2/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    // Reject unsuccessful authorization-code exchanges.
    if (!exchange.ok) {
      return fail('token_exchange_failed');
    }

    // Parse the token response without assuming its structure.
    const tokens: unknown = await exchange.json();

    // Reject responses that are not JSON objects.
    if (!tokens || typeof tokens !== 'object' || Array.isArray(tokens)) {
      return fail('invalid_token_response');
    }

    // Access the token response fields after validating its basic structure.
    const t = tokens as Record<string, unknown>;

    // Require both access and ID tokens for the application session.
    if (
      typeof t.access_token !== 'string' ||
      typeof t.id_token !== 'string'
    ) {
      return fail('invalid_token_response');
    }

    // Verify the Cognito ID token.
    const id = await verifyIdToken(t.id_token);

    // Verify the organizer access token and its authorization requirements.
    const user = await verifyOrganizerAccessToken(t.access_token);

    // Ensure both verified tokens represent the same Cognito user.
    if (id.sub !== user.subject) {
      return fail('authorization_failed');
    }

    // Limit the access-token cookie lifetime to at most 15 minutes.
    const expirySeconds =
      typeof t.expires_in === 'number'
        ? Math.min(t.expires_in, 900)
        : 900;

    // Load the application's secure cookie settings.
    const base = cookieBase(cfg.origin);

    // Store the verified access token in the application session cookie.
    response.cookies.set(accessCookieName, t.access_token, {
      ...base,
      maxAge: expirySeconds,
    });

    // Store the refresh token when Cognito provides one.
    if (typeof t.refresh_token === 'string') {
      response.cookies.set(refreshCookieName, t.refresh_token, {
        ...base,
        maxAge: 86400,
      });
    }

    // Remove the temporary OAuth state and PKCE verifier cookies.
    response.cookies.delete(stateCookieName);
    response.cookies.delete(verifierCookieName);

    // Prevent the successful authentication response from being cached.
    response.headers.set('Cache-Control', 'no-store');

    // Redirect the authenticated organizer to the dashboard.
    return response;
  } catch {
    // Reject unexpected errors without exposing tokens or internal details.
    return fail('unexpected_error');
  }
}
