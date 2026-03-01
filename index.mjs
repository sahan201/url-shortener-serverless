import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import pkg from "pg";
const { Client } = pkg;

const client = new DynamoDBClient({});
const db = DynamoDBDocumentClient.from(client);
const TABLE_NAME = "urls";

const getRDSClient = () => new Client({
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: parseInt(process.env.DB_PORT),
    ssl: { rejectUnauthorized: false }
});

export const handler = async (event) => {

    const method = event.requestContext?.http?.method || event.httpMethod;
    const path = event.rawPath || event.path || "/";
    const segments = path.split("/").filter(Boolean);
    const lastSegment = segments[segments.length - 1];

    try {

        // POST — create short URL (saves to both DynamoDB AND RDS)
        if (method === "POST") {
            const body = JSON.parse(event.body || "{}");
            const { originalUrl } = body;

            if (!originalUrl) {
                return response(400, { error: "originalUrl is required" });
            }

            const shortCode = Math.random().toString(36).substring(2, 8);

            //Save to DynamoDB
            await db.send(new PutCommand({
                TableName: TABLE_NAME,
                Item: {
                    shortCode,
                    originalUrl,
                    createdAt: new Date().toISOString(),
                    clicks: 0
                }
            }));

            // then Save to RDS
            const rds = getRDSClient();
            await rds.connect();
            await rds.query(`
        CREATE TABLE IF NOT EXISTS url_analytics (
          id SERIAL PRIMARY KEY,
          short_code VARCHAR(10) UNIQUE NOT NULL,
          original_url TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT NOW(),
          total_clicks INTEGER DEFAULT 0
        )
      `);
            await rds.query(
                `INSERT INTO url_analytics (short_code, original_url) VALUES ($1, $2)`,
                [shortCode, originalUrl]
            );
            await rds.end();

            return response(201, {
                shortCode,
                originalUrl,
                shortUrl: `https://exouaxaf7i.execute-api.eu-north-1.amazonaws.com/default/hello_Serverless/${shortCode}`
            });
        }

        // GET /stats — see all URLs from RDS
        if (method === "GET" && lastSegment === "stats") {
            const rds = getRDSClient();
            await rds.connect();
            const result = await rds.query(
                `SELECT short_code, original_url, created_at, total_clicks 
         FROM url_analytics 
         ORDER BY created_at DESC`
            );
            await rds.end();
            return response(200, { urls: result.rows });
        }

        // GET /[shortCode] — redirect + increment clicks
        if (method === "GET" && lastSegment !== "hello_Serverless") {
            const shortCode = lastSegment;

            const result = await db.send(new UpdateCommand({
                TableName: TABLE_NAME,
                Key: { shortCode },
                UpdateExpression: "SET clicks = clicks + :inc",
                ConditionExpression: "attribute_exists(shortCode)",
                ExpressionAttributeValues: { ":inc": 1 },
                ReturnValues: "ALL_NEW"
            }));

            if (!result.Attributes) {
                return response(404, { error: "Short URL not found" });
            }

            // Update RDS click count
            const rds = getRDSClient();
            await rds.connect();
            await rds.query(
                `UPDATE url_analytics SET total_clicks = total_clicks + 1 WHERE short_code = $1`,
                [shortCode]
            );
            await rds.end();

            return {
                statusCode: 301,
                headers: { "Location": result.Attributes.originalUrl },
                body: null
            };
        }

        return response(200, { message: "URL Shortener API is running ✅" });

    } catch (err) {
        if (err.name === "ConditionalCheckFailedException") {
            return response(404, { error: "Short URL not found" });
        }
        console.error("Error:", err);
        return response(500, { error: "Internal server error" });
    }
};

const response = (statusCode, body) => ({
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
});