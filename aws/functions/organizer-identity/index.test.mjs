// Verify application authorization independently of the AWS infrastructure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handler, groupNames } from './index.mjs';

const priorClientId = process.env.COGNITO_CLIENT_ID;
const priorEnvironment = process.env.ENVIRONMENT_NAME;
process.env.COGNITO_CLIENT_ID = 'test-client';
process.env.ENVIRONMENT_NAME = 'dev';

test.after(() => {
  if (priorClientId === undefined) delete process.env.COGNITO_CLIENT_ID;
  else process.env.COGNITO_CLIENT_ID = priorClientId;
  if (priorEnvironment === undefined) delete process.env.ENVIRONMENT_NAME;
  else process.env.ENVIRONMENT_NAME = priorEnvironment;
});

const claims = {
  token_use: 'access', client_id: 'test-client',
  scope: 'openid webinar-platform-api/organizer',
  'cognito:groups': '[organizers]',
  sub: 'subject-123', username: 'organizer',
};
const event = (overrides = {}) => ({ requestContext: { authorizer: { claims: { ...claims, ...overrides } } } });

test('rejects absent trusted authorizer context', async () => {
  const result = await handler({ headers: { Authorization: 'Bearer forged' } });
  assert.equal(result.statusCode, 401);
});
test('accepts verified organizer claims', async () => {
  const result = await handler(event());
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body), { subject: 'subject-123', username: 'organizer', role: 'organizer', environment: 'dev' });
  assert.equal(result.headers['Cache-Control'], 'no-store');
});
test('rejects wrong app client', async () => {
  assert.equal((await handler(event({ client_id: 'untrusted-client' }))).statusCode, 403);
});
test('rejects ID tokens', async () => {
  assert.equal((await handler(event({ token_use: 'id' }))).statusCode, 403);
});
test('rejects missing custom OAuth scope', async () => {
  assert.equal((await handler(event({ scope: 'openid email' }))).statusCode, 403);
});
test('rejects users outside organizers group', async () => {
  assert.equal((await handler(event({ 'cognito:groups': '[attendees]' }))).statusCode, 403);
});
test('rejects missing subject', async () => {
  assert.equal((await handler(event({ sub: '' }))).statusCode, 403);
});
test('parses JSON and gateway bracket-format group lists', () => {
  assert.deepEqual(groupNames('["organizers","staff"]'), ['organizers', 'staff']);
  assert.deepEqual(groupNames('[organizers, staff]'), ['organizers', 'staff']);
  assert.deepEqual(groupNames('superorganizers'), ['superorganizers']);
});
