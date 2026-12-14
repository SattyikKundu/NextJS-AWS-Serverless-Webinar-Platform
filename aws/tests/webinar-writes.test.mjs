import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWebinarInput, validateTransition } from '../shared/domain/webinar.mjs';
import { createDraftWebinar, updateWebinar } from '../shared/repositories/webinar-writes.mjs';


// Reusable valid draft input shared by domain and persistence tests.
const valid = {
  title: "Demo",
  startsAtUtc: "2027-01-10T15:00:00Z",
  timezone: "America/New_York",
  capacity: 30,
};

// Tests for validity for webinar writes
// Confirm a valid draft retains its capacity.
test("valid draft fields", () =>
  assert.equal(validateWebinarInput(valid).capacity, 30)
);

// Confirm invalid IANA time zones fail validation.
test("invalid timezone rejected", () =>
  assert.throws(() =>
    validateWebinarInput({ ...valid, timezone: "Bad/Zone" }),
  )
);

// Reject zero-capacity webinars.
test("capacity must be positive", () =>
  assert.throws(() => validateWebinarInput({ ...valid, capacity: 0 })));

// Reject timestamps that include a non-UTC offset.
test("invalid UTC rejected", () =>
  assert.throws(() =>
    validateWebinarInput({
      ...valid,
      startsAtUtc: "2027-01-10T15:00:00-05:00",
    }),
  ));

// Verify a permitted draft-to-published transition.
test("draft to published allowed", () =>
  assert.doesNotThrow(() => validateTransition("draft", "published")));

// Ensure canceled webinars cannot be republished.
test("canceled to published rejected", () =>
  assert.throws(() => validateTransition("canceled", "published")));

// Verify creation uses a non-overwriting DynamoDB condition.
test("create uses conditional put", async () => {
  process.env.WEBINARS_TABLE_NAME = "test"; // Supply a deterministic table name for the unit test.
  let command; // Capture the command sent by the repository.
  const record = await createDraftWebinar(valid, { // Create a draft using an injected mock client.
    send: async (c) => { // Intercept the outgoing DynamoDB command without AWS access.
      command = c; // Save the command for later assertions.
      return {};
    },
  });

  assert.equal(record.status, "draft"); // Check that new records start in draft state.
  assert.equal(record.revision, 1); // Verify the response contains the incremented revision.
  assert.equal(command.input.ConditionExpression, "attribute_not_exists(webinarId)",); // Ensure insert cannot overwrite an existing ID.

});

// Verify atomic revision locking and capacity-floor conditions.
test("update uses atomic revision and capacity condition", async () => {
  process.env.WEBINARS_TABLE_NAME = "test"; // Supply a deterministic table name for the unit test.
  const commands = []; // Collect both the read and update commands.
  const client = { // Create a mock DynamoDB client for repository tests.
    send: async (c) => { // Intercept the outgoing DynamoDB command without AWS access.
      commands.push(c); // Record each command issued by the repository.
      if (commands.length === 1)
        return {
          Item: {
            webinarId: "w1",
            status: "draft",
            revision: 1,
            activeSeats: 5,
          },
        };
      return { Attributes: { webinarId: "w1", revision: 2, capacity: 10 } }; // Return an updated record for the write command.
    },
  };

  const record = await updateWebinar("w1", 1, { capacity: 10 }, client); // Apply a capacity patch using the mock client.
  assert.equal(record.revision, 2); // Verify the response contains the incremented revision.
  assert.match(
    commands[1].input.ConditionExpression,
    /#activeSeats <= :capacity/,
  );

  assert.match(commands[1].input.ConditionExpression, /#revision = :expected/); // Inspect the generated DynamoDB condition expression.
});

// Verify stale revisions are rejected without writing.
test("stale revision rejects before write", async () => {
  process.env.WEBINARS_TABLE_NAME = "test"; // Supply a deterministic table name for the unit test.
  let count = 0; // Track how many DynamoDB calls occur.

  const client = { // Create a mock DynamoDB client for repository tests.
    send: async () => {
      count++; // Count each mock database request.
      return { Item: { revision: 3, status: "draft", activeSeats: 0 } };
    },
  };

  await assert.rejects(updateWebinar("w1", 2, { title: "Updated" }, client), { // Require an HTTP 409 conflict for a stale revision.
    statusCode: 409,
  });

  assert.equal(count, 1); // Confirm only the initial read occurred, not an update.

});
