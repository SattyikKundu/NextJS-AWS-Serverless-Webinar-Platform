
/**
 * Webinar Platform — Webinar Repository Unit Tests
 *
 * Verifies webinar retrieval, DynamoDB command construction,
 * input validation, environment configuration and error handling.
 *
 * All DynamoDB operations use simulated clients.
 * These tests do not communicate with AWS.
 */


import { test, beforeEach, afterEach } from "node:test"; // Import Node.js testing and lifecycle utilities.
import assert from "node:assert/strict";                 // Import strict assertion utilities.
import { GetCommand } from "@aws-sdk/lib-dynamodb";      // Import DynamoDB document client's retrieval command.

// Import the repository function being tested.
import { getWebinarById } from "../shared/repositories/webinar-repository.mjs";

const TEST_TABLE_NAME = "webinar-platform-unit-test-webinars"; // Define a synthetic table name used exclusively by unit tests.

const TEST_WEBINAR_ID = "webinar-test-001";  // Define a synthetic webinar identifier.

const TEST_WEBINAR = { // Define a representative synthetic webinar record.
    webinarId: TEST_WEBINAR_ID,
    title: "Unit Test Webinar",
    timezone: "America/New_York",
    startsAtUtc: "2027-02-15T18:00:00.000Z",
    capacity: 50,
    activeSeats: 0,
    status: "DRAFT",
    revision: 1,
    providerRef: "test-provider-001"
};

let previousTableName; // Store the environment configuration that existed before each test.

// Configure the synthetic table before every test.
beforeEach(() => {
    previousTableName = process.env.WEBINARS_TABLE_NAME;  // Preserve the existing table environment variable.   
    process.env.WEBINARS_TABLE_NAME = TEST_TABLE_NAME;    // Configure the repository to use the synthetic table name.
});

// Restore the original environment configuration after every test.
afterEach(() => {
    // Check whether the variable originally existed.
    if (previousTableName === undefined) {
        delete process.env.WEBINARS_TABLE_NAME; // Remove the variable if it was originally absent.
    } 
    else {
        process.env.WEBINARS_TABLE_NAME = previousTableName; // Restore the original value if it previously existed.
    }
});

/**
 * Create a simulated DynamoDB client.
 *
 * @param {object} response - Simulated DynamoDB response.
 * @returns {object} Mock client and recorded commands.
 */
const createMockClient = (response = {}) => {
    
    const commands = []; // Store every command received by the simulated client.

    // Create an object implementing the required client interface.
    const client = {
        // Simulate the AWS SDK client's asynchronous send method.
        send: async (command) => {
            commands.push(command); // Record the command for subsequent assertions.
            return response;        // Return the configured simulated response.
        }
    };

    return { client, commands }; // Return both the client and its recorded command history.
};

// UT-01: Verify successful retrieval of an existing webinar.
test("returns an existing webinar record", async () => {
   
    // Configure a simulated successful DynamoDB response.
    const { client, commands } = createMockClient({ Item: TEST_WEBINAR });

    // Retrieve the webinar using the simulated client.
    const result = await getWebinarById(TEST_WEBINAR_ID, client);

    assert.deepEqual(result, TEST_WEBINAR); // Verify that the returned record matches the expected object.
    
    assert.equal(commands.length, 1); // Verify that exactly one database command was issued.
});

// UT-02: Verify the generated DynamoDB retrieval command.
test("constructs the correct DynamoDB GetCommand", async () => {

    const { client, commands } = createMockClient({ Item: TEST_WEBINAR }); // Create a simulated successful database client.

    await getWebinarById(TEST_WEBINAR_ID, client); // Execute repository operation.
    assert.equal(commands.length, 1);   // Verify that exactly one command was generated.
    const command = commands[0];        // Retrieve recorded DynamoDB command.

    assert.ok(command instanceof GetCommand); // Verify that command is a GetCommand instance.

    // Verify the complete DynamoDB request configuration.
    assert.deepEqual(command.input, {
        TableName: TEST_TABLE_NAME,
        Key: { webinarId: TEST_WEBINAR_ID },
        ConsistentRead: true
    });
});

// UT-03: Verify retrieval of a nonexistent webinar.
test("returns null when the webinar does not exist", async () => {
    
    const { client, commands } = createMockClient({}); // Simulate a DynamoDB response without an Item property.
    
    const result = await getWebinarById("nonexistent-webinar", client); // Attempt to retrieve a nonexistent webinar.

    assert.equal(result, null);       // Verify the repository's not-found return value.
    assert.equal(commands.length, 1); // Verify that the database lookup was attempted once.
});



// UT-04: Verify rejection of an empty webinar identifier.
test("rejects an empty webinar identifier", async () => {
    
    const { client, commands } = createMockClient(); // Create a simulated database client.

    // Verify that an empty identifier causes a validation error.
    await assert.rejects(
        () => getWebinarById("", client),
        {
            name: "TypeError",
            message: "A valid webinar identifier is required."
        }
    );

    assert.equal(commands.length, 0); // Verify that invalid input never reaches the database.
});


// UT-05: Verify rejection of whitespace-only identifiers.
test("rejects a whitespace-only webinar identifier", async () => {
    
    const { client, commands } = createMockClient(); // Create a simulated database client.

    await assert.rejects(  // Verify that whitespace-only input is rejected.
        () => getWebinarById("   ", client),
        {
            name: "TypeError",
            message: "A valid webinar identifier is required."
        }
    );

    assert.equal(commands.length, 0); // Verify that no database command was issued.
});


// UT-06: Verify rejection of invalid identifier data types.
test("rejects non-string webinar identifiers", async () => {
    
    const { client, commands } = createMockClient(); // Create a simulated database client.

    // Define representative invalid identifier values.
    const invalidIdentifiers = [
        undefined,
        null,
        123,
        true,
        {},
        []
    ];

    
    for (const invalidIdentifier of invalidIdentifiers) { // Verify that every invalid identifier is rejected.
        
        await assert.rejects( // Confirm that repository raises a validation error.
            () => getWebinarById(invalidIdentifier, client),
            {
                name: "TypeError",
                message: "A valid webinar identifier is required."
            }
        );
    }

    assert.equal(commands.length, 0); // Verify that none of invalid inputs reached database.
});


// UT-07: Verify missing and invalid table configuration.
test("rejects missing or empty table configuration", async () => {
    
    const { client, commands } = createMockClient(); // Create a simulated database client.
    
    delete process.env.WEBINARS_TABLE_NAME; // Remove table environment variable.

    await assert.rejects( // Verify that missing configuration raises an explicit error.
        () => getWebinarById(TEST_WEBINAR_ID, client),
        {
            name: "Error",
            message: "WEBINARS_TABLE_NAME is not configured."
        }
    );

    process.env.WEBINARS_TABLE_NAME = ""; // Configure an empty table name.

    
    await assert.rejects( // Verify that an empty table name is also rejected.
        () => getWebinarById(TEST_WEBINAR_ID, client),
        {
            name: "Error",
            message: "WEBINARS_TABLE_NAME is not configured."
        }
    );

    process.env.WEBINARS_TABLE_NAME = "   "; // Configure a whitespace-only table name.

    
    await assert.rejects( // Verify that whitespace-only configuration is rejected.
        () => getWebinarById(TEST_WEBINAR_ID, client),
        {
            name: "Error",
            message: "WEBINARS_TABLE_NAME is not configured."
        }
    );

    assert.equal(commands.length, 0); // Verify that invalid configuration never reaches DynamoDB.
});


// UT-08: Verify propagation of DynamoDB service failures.
test("propagates DynamoDB service errors", async () => {
    
    const expectedError = new Error("Simulated DynamoDB service failure."); // Create a representative simulated database error.

    let requestCount = 0; // Track number of simulated database requests.

    // Create a client that always fails.
    const client = { 
        send: async () => {      // Simulate an unsuccessful AWS SDK request.
            requestCount += 1;   // Record the attempted database operation.
            throw expectedError; // Throw the original simulated service error.
        }
    };

    // Verify that the repository propagates the original error.
    await assert.rejects(
        () => getWebinarById(TEST_WEBINAR_ID, client),
        (actualError) => {
            assert.strictEqual(actualError, expectedError); // Confirm that original error object was preserved.
            return true; // Indicate that rejection assertion succeeded.
        }
    );

    assert.equal(requestCount, 1); // Verify that exactly one database request was attempted.
});
