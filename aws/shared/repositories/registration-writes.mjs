/** Atomically reserve a webinar seat, an active attendee claim, and immutable history. */
import { createHmac, randomUUID } from 'node:crypto';
import { GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { dynamodbDocumentClient } from '../clients/dynamodb.mjs';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

// Build typed API errors without exposing internal AWS or attendee details.
function fail(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

// Cache the secret only in this Lambda execution environment, reducing API calls.
let cachedDigestKey;
const secretsClient = new SecretsManagerClient({});

// Load the high-entropy key from Secrets Manager without logging its value.
export async function loadDigestKey(client = secretsClient) {
  // Reuse the cached key for warm Lambda invocations.
  if (cachedDigestKey) return cachedDigestKey;
  const arn = process.env.REGISTRATION_DIGEST_SECRET_ARN;
  // Fail closed when no approved secret is configured.
  if (!arn) throw new Error('Registration digest secret ARN is missing');
  const result = await client.send(new GetSecretValueCommand({ SecretId: arn }));
  const key = result.SecretString;
  // Reject invalid secrets instead of weakening identity protection.
  if (typeof key !== 'string' || Buffer.byteLength(key, 'utf8') < 32) {
    throw new Error('Registration digest secret must contain 32 or more bytes');
  }
  cachedDigestKey = key;
  return key;
}

// Validate the configured table names before starting a transaction.
function configuration() {
  const webinars = process.env.WEBINARS_TABLE_NAME;
  const registrations = process.env.REGISTRATIONS_TABLE_NAME;
  // Do not attempt a database write with missing table configuration.
  if (!webinars || !registrations) throw new Error('Registration table configuration missing');
  return { webinars, registrations };
}

// Normalize an email and reject malformed or excessively long input.
export function normalizeEmail(email) {
  // Require a string before trimming or validating email syntax.
  if (typeof email !== 'string') fail(422, 'Invalid email');
  const normalized = email.trim().toLowerCase();
  // Enforce a practical email length limit and basic syntax checks.
  if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    fail(422, 'Invalid email');
  }
  return normalized;
}

// Derive a keyed, non-reversible identifier instead of storing email as the active key.
export function digestEmail(email, secret) {
  return createHmac('sha256', secret).update(normalizeEmail(email), 'utf8').digest('hex');
}

// Create the registration and seat reservation in a single all-or-nothing transaction.
export async function registerAttendee(input, { client = dynamodbDocumentClient, now = new Date(), id = randomUUID(), getKey = loadDigestKey } = {}) {
  const { webinars, registrations } = configuration();
  // Reject malformed envelopes and unexpected fields before touching DynamoDB.
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(422, 'Invalid registration');
  // Reject extra fields to prevent client-owned persistence attributes.
  if (Object.keys(input).some(field => !['webinarId', 'email', 'name'].includes(field))) fail(422, 'Unsupported registration field');
  // Ensure the webinar identifier is a valid URL-safe identifier.
  if (typeof input.webinarId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.webinarId)) fail(422, 'Invalid webinar ID');
  // Require a bounded attendee display name.
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 160) fail(422, 'Invalid name');
  const email = normalizeEmail(input.email);
  // Resolve the key only after input validation, to avoid needless secret reads.
  const emailDigest = digestEmail(email, await getKey());
  const timestamp = now.toISOString();
  const registrationId = id;
  const activeKey = { webinarId: input.webinarId, emailDigest };
  const record = { ...activeKey, registrationId, name: input.name.trim(), email, status: 'active', createdAt: timestamp };
  const history = { ...record, emailDigest: `HISTORY#${registrationId}`, attendeeDigest: emailDigest, recordType: 'registration-history' };
  try {
    await client.send(new TransactWriteCommand({
      TransactItems: [
        { Update: {
          TableName: webinars,
          Key: { webinarId: input.webinarId },
          UpdateExpression: 'SET #seats = #seats + :one, #updated = :now',
          ConditionExpression: '#status = :published AND #starts > :now AND attribute_exists(#capacity) AND #seats < #capacity',
          ExpressionAttributeNames: { '#seats': 'activeSeats', '#updated': 'updatedAt', '#status': 'status', '#starts': 'startsAtUtc', '#capacity': 'capacity' },
          ExpressionAttributeValues: { ':one': 1, ':published': 'published', ':now': timestamp },
        } },
        { Put: { TableName: registrations, Item: record, ConditionExpression: 'attribute_not_exists(webinarId) AND attribute_not_exists(emailDigest)' } },
        { Put: { TableName: registrations, Item: history, ConditionExpression: 'attribute_not_exists(webinarId) AND attribute_not_exists(emailDigest)' } },
      ],
    }));
    // Do not disclose registration IDs through this anonymous endpoint.
    return { accepted: true, repeated: false };
  } catch (error) {
    // A canceled/duplicate/full webinar can cause transaction cancellation; check the active claim only.
    // A transaction cancellation may mean a duplicate or an unavailable webinar.
    if (error?.name === 'TransactionCanceledException') {
      const existing = await client.send(new GetCommand({ TableName: registrations, Key: activeKey, ConsistentRead: true }));
      // Reuse the active registration ID rather than incrementing capacity again.
      if (existing.Item?.status === 'active') {
        // Do not disclose another attendee's existing registration identifier.
        return { accepted: true, repeated: true };
      }
      fail(409, 'Registration unavailable or webinar full');
    }
    // Propagate infrastructure errors to the handler, which returns a sanitized 503.
    throw error;
  }
}
