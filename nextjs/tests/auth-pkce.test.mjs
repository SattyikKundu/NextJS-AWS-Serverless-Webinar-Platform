// Pure Node test keeps PKCE verification independent of Next.js and AWS credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPkce, isSafeState } from '../lib/auth/pkce.mjs';
import { createHash } from 'node:crypto';

test('PKCE verifier produces S256 challenge', () => {
  const result = createPkce();
  assert.match(result.verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(result.challenge, createHash('sha256').update(result.verifier).digest('base64url'));
  assert.ok(isSafeState(result.state));
});
test('state and verifier are unpredictable per request', () => {
  const a = createPkce(); const b = createPkce();
  assert.notEqual(a.state, b.state);
  assert.notEqual(a.verifier, b.verifier);
});
test('malformed state values are rejected', () => {
  assert.equal(isSafeState(''), false);
  assert.equal(isSafeState('hello'), false);
  assert.equal(isSafeState(null), false);
});
