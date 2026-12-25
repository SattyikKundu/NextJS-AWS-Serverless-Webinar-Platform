/** Public read-only catalog. Never return raw DynamoDB records. */
import { ScanCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { dynamodbDocumentClient } from '../../shared/clients/dynamodb.mjs';

const respond = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30' },
  body: JSON.stringify(payload),
});

// Explicit public projection prevents accidental leakage of organizer and internal fields.
export function publicWebinar(record, now = Date.now()) {
  if (!record || record.status !== 'published' || typeof record.startsAtUtc !== 'string' ||
      !Number.isFinite(Date.parse(record.startsAtUtc)) || Date.parse(record.startsAtUtc) <= now) return null;
  if (typeof record.webinarId !== 'string' || typeof record.title !== 'string') return null;
  const capacity = Number.isSafeInteger(record.capacity) ? record.capacity : null;
  const registered = Number.isSafeInteger(record.activeRegistrationCount) ? record.activeRegistrationCount :
    (Number.isSafeInteger(record.activeSeatCount) ? record.activeSeatCount : null);
  return {
    id: record.webinarId,
    title: record.title,
    description: typeof record.description === 'string' ? record.description : '',
    startsAtUtc: record.startsAtUtc,
    timezone: typeof record.timezone === 'string' ? record.timezone : 'UTC',
    capacity,
    availableSeats: capacity !== null && registered !== null ? Math.max(0, capacity - registered) : null,
  };
}

// Read only the public routes and cap scans to prevent unbounded invocation costs.
export async function handler(event, { client = dynamodbDocumentClient, now = Date.now() } = {}) {
  if (event?.httpMethod !== 'GET') return respond(405, { error: 'Method not allowed' });
  const table = process.env.WEBINARS_TABLE_NAME;
  if (!table) return respond(503, { error: 'Catalog unavailable' });
  try {
    const id = event?.pathParameters?.id;
    if (id !== undefined && id !== null) {
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return respond(404, { error: 'Webinar not found' });
      const result = await client.send(new GetCommand({ TableName: table, Key: { webinarId: id } }));
      const webinar = publicWebinar(result.Item, now);
      return webinar ? respond(200, { webinar }) : respond(404, { error: 'Webinar not found' });
    }
    const webinars = [];
    let cursor;
    // A bounded scan is acceptable for this small portfolio catalog; a GSI is needed at scale.
    for (let page = 0; page < 5; page += 1) {
      const result = await client.send(new ScanCommand({
        TableName: table,
        FilterExpression: '#status = :published AND #starts > :now',
        ExpressionAttributeNames: { '#status': 'status', '#starts': 'startsAtUtc' },
        ExpressionAttributeValues: { ':published': 'published', ':now': new Date(now).toISOString() },
        Limit: 100,
        ExclusiveStartKey: cursor,
      }));
      for (const item of result.Items ?? []) {
        const webinar = publicWebinar(item, now);
        if (webinar) webinars.push(webinar);
      }
      cursor = result.LastEvaluatedKey;
      if (!cursor) break;
    }
    webinars.sort((a, b) => a.startsAtUtc.localeCompare(b.startsAtUtc));
    return respond(200, { webinars: webinars.slice(0, 100), truncated: Boolean(cursor) || webinars.length > 100 });
  } catch (error) {
    console.error('Public catalog failure', { name: error?.name ?? 'Error' });
    return respond(503, { error: 'Catalog temporarily unavailable' });
  }
}
