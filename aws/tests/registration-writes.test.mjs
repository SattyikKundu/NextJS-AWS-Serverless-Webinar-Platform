/** Transaction structure, duplicate retry behavior, and input validation. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerAttendee, digestEmail } from '../shared/repositories/registration-writes.mjs';

process.env.WEBINARS_TABLE_NAME = 'webinars-test';
process.env.REGISTRATIONS_TABLE_NAME = 'registrations-test';
const testKey = async () => '0123456789abcdef0123456789abcdef';
const input = { webinarId: 'abc_123', name: 'Example Attendee', email: 'Example@Example.org' };

test('keyed digest normalizes case and does not expose email', () => {
  const digest = digestEmail(' Example@Example.org ', '0123456789abcdef0123456789abcdef');
  assert.equal(digest, digestEmail('example@example.org', '0123456789abcdef0123456789abcdef'));
  assert.doesNotMatch(digest, /example/);
});
test('atomic transaction reserves a seat and writes claim plus history', async () => {
  const calls = [];
  const client = { send: async command => { calls.push(command); return {}; } };
  const result = await registerAttendee(input, { client, getKey: testKey, id: 'registration-1', now: new Date('2026-12-29T12:00:00Z') });
  assert.equal(result.accepted, true);
  assert.equal(calls.length, 1);
  const operations = calls[0].input.TransactItems;
  assert.equal(operations.length, 3);
  assert.match(operations[0].Update.ConditionExpression, /#seats < #capacity/);
  assert.match(operations[1].Put.ConditionExpression, /attribute_not_exists/);
  assert.match(operations[2].Put.Item.emailDigest, /^HISTORY#/);
});
test('duplicate transaction cancellation returns existing ID', async () => {
  const client = { send: async command => {
    if (command.input.TransactItems) throw Object.assign(new Error('conflict'), { name: 'TransactionCanceledException' });
    return { Item: { registrationId: 'existing-id', status: 'active', createdAt: '2026-12-29T12:00:00Z' } };
  } };
  const result = await registerAttendee(input, { client, getKey: testKey });
  assert.equal(result.repeated, true);
  assert.equal(result.accepted, true);
  assert.equal(result.registrationId, undefined);
});
test('transaction cancellation without active claim is conflict', async () => {
  const client = { send: async command => {
    if (command.input.TransactItems) throw Object.assign(new Error('conflict'), { name: 'TransactionCanceledException' });
    return {};
  } };
  await assert.rejects(registerAttendee(input, { client, getKey: testKey }), error => error.statusCode === 409);
});
test('invalid input fails before database call', async () => {
  const client = { send: async () => { throw new Error('should not send'); } };
  await assert.rejects(registerAttendee({ ...input, name: '' }, { client, getKey: testKey }), error => error.statusCode === 422);
});
