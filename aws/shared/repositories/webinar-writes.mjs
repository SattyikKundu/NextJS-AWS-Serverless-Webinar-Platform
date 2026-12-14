// Conditional DynamoDB writes protect webinar revisions and capacity floors.
import { randomUUID } from 'node:crypto';
import { PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { dynamodbDocumentClient } from '../clients/dynamodb.mjs';
import { validateWebinarInput, validateTransition } from '../domain/webinar.mjs';
import { getWebinarById } from './webinar-repository.mjs';

// Read and validate the DynamoDB table name at request time.
function table() {
  const name = process.env.WEBINARS_TABLE_NAME; // Load the table configured for this deployment.
  if (!name?.trim()) throw new Error("WEBINARS_TABLE_NAME is not configured"); // Fail early when the table name is absent.
  return name;
}

// Represent optimistic-lock failures as HTTP 409 conflicts.
function conflict(message) {
  const e = new Error(message); // Create an error carrying the caller-facing conflict reason.
  e.statusCode = 409; // Mark this error as a conflict for the API handler.
  return e;
}

// Translate DynamoDB conditional failures into API conflicts.
function normalizeAwsError(error) {
  if (error?.name === "ConditionalCheckFailedException")
    throw conflict("Stale revision or capacity conflict");
  throw error; // Preserve unrelated AWS errors for upstream handling.
}

// Validate, construct, and conditionally insert a draft webinar.
export async function createDraftWebinar(
  input,
  client = dynamodbDocumentClient,
  organizerSub = undefined,
) {
  const data = validateWebinarInput(input); // Validate required fields before touching DynamoDB.
  const now = new Date().toISOString(); // Use one timestamp for creation and last-update metadata.
  const webinar = { // Assemble server-owned fields alongside validated client data.
    ...data,
    ...(organizerSub ? { organizerSub } : {}),
    webinarId: randomUUID(),
    status: "draft",
    revision: 1,
    activeSeats: 0,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await client.send(
      new PutCommand({ // Use a PutCommand with a no-existing-ID precondition.
        TableName: table(),
        Item: webinar,
        ConditionExpression: "attribute_not_exists(webinarId)",
      }),
    );
  } catch (error) {
    normalizeAwsError(error);
  }
  return webinar; // Return the newly created draft after persistence succeeds.
}


// Apply a validated patch using optimistic revision locking.
export async function updateWebinar(webinarId, expectedRevision, patch, client = dynamodbDocumentClient) {

  if (typeof webinarId !== "string" || !webinarId.trim()){ // Reject missing or blank webinar identifiers.
    throw new TypeError("webinarId is required");
  }

  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) { // Require a positive integer revision supplied by the caller.
    const e = new Error("A positive expectedRevision is required");
    e.statusCode = 422;
    throw e;
  }

  if (!patch || typeof patch !== "object" || Array.isArray(patch)) { // Require a JSON-object-like patch, not null or an array.
    const e = new Error("Invalid patch");
    e.statusCode = 422;
    throw e;
  }

  const { status, ...changes } = patch; // Separate lifecycle changes from ordinary field updates.

  if (status === undefined && Object.keys(changes).length === 0) { // Reject requests that change no fields.
    const e = new Error("No changes provided");
    e.statusCode = 422;
    throw e;
  }

  // Validate only the ordinary fields present in the patch.
  const fields = Object.keys(changes).length ? validateWebinarInput(changes, { partial: true }) : {};

  const current = await getWebinarById(webinarId, client); // Load the current record before validating the transition.

  if (!current) { // Return a not-found error for unknown webinar IDs.
    const e = new Error("Webinar not found");
    e.statusCode = 404;
    throw e;
  }

  if (current.revision !== expectedRevision) { // Reject stale client revisions before issuing a write.
    throw conflict("Stale revision");
  }

  if (status !== undefined) { // Require the stored lifecycle state to remain unchanged.
    validateTransition(current.status, status);
  }

  if (current.status === "canceled" && Object.keys(fields).length) { // Prevent ordinary-field edits to canceled webinars.
    const e = new Error("Canceled webinar is immutable");
    e.statusCode = 422;
    throw e;
  }

  const updates = { // Build the new attributes and update timestamp.
    ...fields,
    ...(status === undefined ? {} : { status }),
    updatedAt: new Date().toISOString(),
  };

  // Declare only the attribute name required by every update.
  const names = {
    "#revision": "revision",
  };

  const values = { // Bind expected and incremented revision values.
    ":expected": expectedRevision,
    ":next": expectedRevision + 1,
  };

  const clauses = ["#revision = :next"]; // Begin the SET expression with the next revision.
  let i = 0; // Index generated expression placeholders for patched fields.

  for (const [key, value] of Object.entries(updates)) { // Add every validated update field to the DynamoDB expression.
    const k = `#f${i}`,
      v = `:v${i}`;
    names[k] = key; // Associate the placeholder with its real field name.
    values[v] = value; // Bind the new field value safely.
    clauses.push(`${k} = ${v}`); // Append this assignment to the atomic update.
    i++; // Advance placeholder numbering for the next field.
  }

  const conditions = ["#revision = :expected"]; // Require the stored revision to match the caller's expectation.

  // Only declare the active-seats placeholder when enforcing the capacity floor.
  if (fields.capacity !== undefined) {  // Guard against lowering capacity below currently active seats.
    names["#activeSeats"] = "activeSeats";
    values[":capacity"] = fields.capacity;
    conditions.push("#activeSeats <= :capacity");  // Enforce the active-seat floor inside DynamoDB.
  }


  if (status !== undefined) { // Require the stored lifecycle state to remain unchanged.
    names["#status"] = "status";
    values[":oldStatus"] = current.status;
    conditions.push("#status = :oldStatus"); // Avoid racing with another status update.
  }

  try {
    const result = await client.send(
      new UpdateCommand({ // Construct a DynamoDB UpdateCommand for this webinar.
        TableName: table(),
        Key: { webinarId },
        UpdateExpression: "SET " + clauses.join(", "),
        ConditionExpression: conditions.join(" AND "),
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: "ALL_NEW",
      }),
    );
    return result.Attributes; // Return the saved attributes to the API layer.
  }
  catch (error) { // Translate conditional-write failures and preserve other errors.
    normalizeAwsError(error);
  }
}
