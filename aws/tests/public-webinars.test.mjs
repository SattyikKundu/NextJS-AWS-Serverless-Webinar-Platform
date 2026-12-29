import test from 'node:test';
import assert from 'node:assert/strict';
import { handler, publicWebinar } from '../functions/public-webinars/index.mjs';

const future = '2099-01-01T12:00:00Z';
const base = { webinarId: 'abc_123', title: 'Demo', description: 'Public event', startsAtUtc: future,
  timezone: 'America/New_York', status: 'published', capacity: 20, organizerSub: 'SECRET',
  reminderOffsetsMinutes: [60], activeRegistrationCount: 4 };

test('only public fields are returned', () => {
  const result = publicWebinar(base, Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(result.availableSeats, 16);
  assert.equal(result.organizerSub, undefined);
  assert.equal(result.reminderOffsetsMinutes, undefined);
});
test('draft, canceled and past webinars are hidden', () => {
  for (const status of ['draft', 'canceled']) assert.equal(publicWebinar({ ...base, status }), null);
  assert.equal(publicWebinar({ ...base, startsAtUtc: '2020-01-01T00:00:00Z' }), null);
});
test('list filters private webinars', async () => {
  process.env.WEBINARS_TABLE_NAME = 'test';
  const client = { send: async () => ({ Items: [base, { ...base, status: 'draft' }] }) };
  const response = await handler({ httpMethod: 'GET' }, { client, now: Date.parse('2026-01-01T00:00:00Z') });
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.webinars.length, 1);
  assert.equal(JSON.stringify(body).includes('SECRET'), false);
});
test('private detail cannot be fetched', async () => {
  process.env.WEBINARS_TABLE_NAME = 'test';
  const client = { send: async () => ({ Item: { ...base, status: 'draft' } }) };
  const response = await handler({ httpMethod: 'GET', pathParameters: { id: 'abc_123' } }, { client });
  assert.equal(response.statusCode, 404);
});
test('writes are not supported', async () => {
  const response = await handler({ httpMethod: 'POST' });
  assert.equal(response.statusCode, 405);
});
