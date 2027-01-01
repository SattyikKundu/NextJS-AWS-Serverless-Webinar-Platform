/** Public registration handler contract and sanitized error behavior. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../functions/public-registration/index.mjs';

// Construct the smallest valid API Gateway request envelope.
function event(body) { return { httpMethod: 'POST', body: JSON.stringify(body) }; }
const input = { webinarId: 'abc_123', name: 'Example Attendee', email: 'example@example.org' };

test('new registration returns privacy-safe 202 and no-store', async () => {
  const result = await handler(event(input), { register: async () => ({ registrationId: 'id1', status: 'active', repeated: false }) });
  assert.equal(result.statusCode, 202);
  assert.doesNotMatch(result.body, /id1/);
  assert.equal(result.headers['Cache-Control'], 'no-store');
});
test('repeat receives identical public response', async () => {
  const result = await handler(event(input), { register: async () => ({ registrationId: 'id1', status: 'active', repeated: true }) });
  assert.equal(result.statusCode, 202);
  assert.doesNotMatch(result.body, /id1/);
});
test('invalid JSON and wrong method are rejected', async () => {
  assert.equal((await handler({ httpMethod: 'POST', body: '{' })).statusCode, 422);
  assert.equal((await handler({ httpMethod: 'GET' })).statusCode, 405);
});
test('unexpected failures are sanitized', async () => {
  const result = await handler(event(input), { register: async () => { throw new Error('secret'); } });
  assert.equal(result.statusCode, 503);
  assert.doesNotMatch(result.body, /secret/);
});
