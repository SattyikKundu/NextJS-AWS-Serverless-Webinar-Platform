
/*
 * Webinar Platform — Shared DynamoDB Client
 *
 * Provides a reusable DynamoDB document client for
 * application repositories and AWS Lambda functions.
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb"; // Import the low-level DynamoDB service client.

import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb"; // Import the higher-level DynamoDB document client.

// Create the underlying DynamoDB service client.
// The AWS SDK automatically resolves the region and credentials
// from the available environment and credential provider chain.
const dynamodbClient = new DynamoDBClient({});

// Create and export a reusable DynamoDB document client.
// This client converts native JavaScript values into DynamoDB
// attribute values and converts retrieved items back into JavaScript.
export const dynamodbDocumentClient = DynamoDBDocumentClient.from(
    dynamodbClient,
    {
        marshallOptions: {              // Configure how JavaScript values are serialized.
            removeUndefinedValues: true // Omit undefined properties when serializing objects.
        }
    }
);
