
/**
 * Webinar Platform — Webinar Repository
 *
 * Encapsulates DynamoDB data-access operations for
 * webinar records.
 *
 * Business rules and HTTP response handling belong
 * outside this repository.
 */


import { GetCommand }             from "@aws-sdk/lib-dynamodb";   // Import the command used to retrieve a single DynamoDB item.
import { dynamodbDocumentClient } from "../clients/dynamodb.mjs"; // Import the reusable DynamoDB document client.

/**
 * Retrieve a webinar record by its unique identifier.
 *
 * @param {string} webinarId - Unique webinar identifier.
 * @param {object} client - DynamoDB document client.
 * @returns {Promise<object|null>} Webinar record or null.
 */
export const getWebinarById = async (webinarId, client = dynamodbDocumentClient) => {
    // Reject missing, empty or non-string webinar identifiers.

    if (typeof webinarId !== "string" || webinarId.trim().length === 0) { // Stop before making an unnecessary DynamoDB request.
        throw new TypeError("A valid webinar identifier is required.");
    }
    
    const tableName = process.env.WEBINARS_TABLE_NAME; // Read configured table name from environment.

    if (!tableName || tableName.trim().length === 0) {             // Ensure that the required table configuration exists.
        throw new Error("WEBINARS_TABLE_NAME is not configured."); // Fail explicitly instead of querying an undefined table.
    }

    // Construct a targeted DynamoDB GetItem operation.
    const command = new GetCommand({
        TableName: tableName,           // Identify the table containing webinar records.
        Key: { webinarId: webinarId },  // Identify the item using its partition key.
        ConsistentRead: true            // Request a strongly consistent read.
    });

   
    const response = await client.send(command); // Send command to DynamoDB and await its response.

    return response.Item ?? null;  // Return retrieved item, or null if it does not exist.
};
