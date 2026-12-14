/** Cognito-protected organizer webinar API. The authorizer context is the only identity source. */
import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { dynamodbDocumentClient } from '../../shared/clients/dynamodb.mjs';
import { createDraftWebinar, updateWebinar } from '../../shared/repositories/webinar-writes.mjs';
import { getWebinarById } from '../../shared/repositories/webinar-repository.mjs';

// Require this custom OAuth scope for organizer API access.
const SCOPE = "webinar-platform-api/organizer";

// Create a JSON API Gateway response with no-store headers.
const reply = (statusCode, data) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(data),
});


// Normalize Cognito groups from array or gateway string formats.
function groups(value) {
  if (Array.isArray(value)) return value; // Accept groups already supplied as an array.
  if (typeof value !== "string") return []; // Treat absent or unexpected group data as no memberships.
  const s = value.trim(); // Remove whitespace around the groups claim.
  if (s.startsWith("[") && s.endsWith("]")) { // Handle bracket-delimited groups claims.
    try {
      const parsed = JSON.parse(s); // Decode JSON-encoded group lists.
      if (Array.isArray(parsed)) return parsed; // Use the decoded array when valid.
    } catch {
      /* API Gateway may use bracket-delimited groups. */
    }
    return s
      .slice(1, -1)
      .split(",")
      .map((x) => x.trim());
  }
  return [s]; // Treat a single unbracketed group as one membership.
}


// Extract the organizer ID exclusively from trusted authorizer claims.
export function organizerSubject(event) {
  // Read claims supplied by API Gateway's Cognito authorizer.
  const claims = event?.requestContext?.authorizer?.claims;
  if (!claims || typeof claims !== "object") return null; // Reject requests without a valid claims object.
  if (
    !process.env.COGNITO_CLIENT_ID ||
    claims.client_id !== process.env.COGNITO_CLIENT_ID ||
    claims.token_use !== "access"
  )
    return null;
  if (
    !String(claims.scope ?? "")
      .split(/\s+/)
      .includes(SCOPE)
  )
    return null;
  if (!groups(claims["cognito:groups"]).includes("organizers")) return null; // Enforce required Cognito client, token type, and scope.
  return typeof claims.sub === "string" && claims.sub ? claims.sub : null; // Return a nonempty Cognito subject or deny access.
}


// Decode and validate the API Gateway JSON request body.
function parseBody(event) {
  if (!event?.body) { // Enforce required Cognito client, token type, and scope.
    const e = new Error("JSON request body required"); // Create an HTTP-classified request error.
    e.statusCode = 400; // Mark invalid request bodies as HTTP 400.
    throw e; // Propagate the classified error to the handler.
  }
  try {
    const body = JSON.parse(
      event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body,
    );
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new Error("Expected object");
    return body; // Pass the validated object to the API operation.
  }
  catch {
    const e = new Error("Invalid JSON object"); // Create an HTTP-classified request error.
    e.statusCode = 400; // Mark invalid request bodies as HTTP 400.
    throw e; // Propagate the classified error to the handler.
  }
}


// List records belonging to the authenticated organizer.
async function listWebinars(subject, client) {
  const tableName = process.env.WEBINARS_TABLE_NAME; // Read the deployed DynamoDB table name.
  if (!tableName) throw new Error("WEBINARS_TABLE_NAME is not configured"); // Enforce required Cognito client, token type, and scope.
  const items = []; // Accumulate matching webinars across scan pages.
  let cursor; // Track DynamoDB pagination state.
  do {
    const response = await client.send(
      new ScanCommand({ // Use DynamoDB Scan with an organizer ownership filter.
        TableName: tableName,
        FilterExpression: "#owner = :owner",
        ExpressionAttributeNames: { "#owner": "organizerSub" },
        ExpressionAttributeValues: { ":owner": subject },
        ExclusiveStartKey: cursor,
        Limit: 100,
      }),
    );
    items.push(...(response.Items ?? [])); // Append records from the current page.
    cursor = response.LastEvaluatedKey; // Advance to the next page when available.
  } while (cursor);
  return items.sort((a, b) =>
    String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")),
  );
}


// Route authenticated GET, POST, and PATCH requests.
export async function handler(
  event,
  {
    client = dynamodbDocumentClient,
    create = createDraftWebinar,
    update = updateWebinar,
    get = getWebinarById,
  } = {},
) {
  const subject = organizerSubject(event); // Validate authorizer claims and obtain the organizer's subject.
  if (!subject) {
    return reply(event?.requestContext?.authorizer?.claims ? 403 : 401, { error: "Unauthorized", });
  }
  const method = event?.httpMethod; // Read the HTTP method from the API Gateway event.
  const id = event?.pathParameters?.id; // Read an optional webinar ID from route parameters.

  try {
    if (method === "GET" && !id) {
      return reply(200, { webinars: await listWebinars(subject, client) });
    }
    if (method === "POST" && !id) { // Enforce required Cognito client, token type, and scope.
      const body = parseBody(event);
      const created = await create(body, client, subject); // Persist a validated draft with the verified organizer ID.
      return reply(201, created);
    }
    if (method === "PATCH" && id) { // Enforce required Cognito client, token type, and scope.
      const body = parseBody(event);
      const { expectedRevision, ...patch } = body; // Separate optimistic-lock revision from the requested changes.
      const current = await get(id, client); // Fetch the existing webinar before authorization.
      if (!current) return reply(404, { error: "Webinar not found" }); // Enforce required Cognito client, token type, and scope.
      if (current.organizerSub !== subject)
        return reply(404, { error: "Webinar not found" });
      return reply(200, await update(id, expectedRevision, patch, client)); // Return the conditionally updated webinar.
    }
    return reply(405, { error: "Method not allowed" }); // Reject unsupported route and method combinations.
  }
  catch (error) {
    if (error?.name === "ConditionalCheckFailedException") {
      return reply(409, { error: "Revision or capacity conflict" });
    }
    if (
      Number.isInteger(error?.statusCode) &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      return reply(error.statusCode, { error: error.message }); // Return a safe client error message.
    }
    console.error("Webinar operation failed", { name: error?.name ?? "Error" }); // Log unexpected failures without exposing internal details.
    return reply(500, { error: "Internal server error" }); // Return a generic server error for unexpected exceptions.
  }
}
