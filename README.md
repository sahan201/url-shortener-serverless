# Serverless URL Shortener — AWS Lambda + VPC + DynamoDB + RDS

A production-grade serverless URL shortener built entirely on AWS with no EC2 instances, no servers to manage, and full VPC network isolation.

**Live API:** `https://exouaxaf7i.execute-api.eu-north-1.amazonaws.com/default/hello_Serverless`

---

## Architecture

```
Internet
    │
API Gateway (public HTTPS endpoint)
    │
Internet Gateway
    |
(VPC (10.0.0.0/16) ── eu-north-1) -> ( Public Subnet (eu-north-1a) + Public Subnet (eu-north-1b) )
                                             └── NAT Gateway
                                    
                                     ( Private Subnet (eu-north-1a) + Private Subnet (eu-north-1b) )
                                             └── Lambda Function
                                                      │  
                                                      ├──► DynamoDB (via VPC Gateway Endpoint)           
                                                      │    └── urls table (NoSQL — fast redirects)       
                                                      │                                                   
                                                      └──► RDS PostgreSQL (private subnet, no public IP) 
                                                           └── url_analytics table (SQL — analytics)

## Features

- **POST** `/shorten` — creates a short URL, writes to both DynamoDB and RDS
- **GET** `/{shortCode}` — 301 redirect to original URL + increments click counter
- **GET** `/stats` — returns all URLs with click counts from RDS PostgreSQL
- Zero servers — Lambda runs only when triggered, billed per 50ms execution
- Atomic click tracking using DynamoDB `ConditionExpression`
- Dual-database architecture: DynamoDB for speed, RDS for relational analytics
- All traffic stays inside VPC — DynamoDB accessed via VPC Gateway Endpoint

---

## AWS Services Used

1. Lambda               | Serverless compute — runs the API logic 
2. API Gateway          | HTTP endpoint — routes requests to Lambda 
3. DynamoDB             | NoSQL database — stores short URLs for fast lookups 
4. RDS PostgreSQL       | SQL database — stores analytics and click counts 
5. VPC                  | Private network — isolates all resources 
6. Private Subnets      | Lambda and RDS run here, no direct internet access 
7. Public Subnets       | NAT Gateway lives here 
8. NAT Gateway          | Allows Lambda outbound internet access 
9. VPC Gateway Endpoint | Private tunnel from Lambda to DynamoDB 
10. Security Groups     | Firewall — rds-sg only accepts traffic from lambda-sg 
11. IAM Roles           | Least-privilege access for Lambda to DynamoDB 
12. CloudWatch          | Logs and monitoring for Lambda executions

## API Reference

### Create Short URL
```
POST /default/hello_Serverless

Body:
{
  "originalUrl": "https://github.com/sahan201"
}

Response 201:
{
  "shortCode": "abc123",
  "originalUrl": "https://github.com/sahan201",
  "shortUrl": "https://exouaxaf7i.execute-api.eu-north-1.amazonaws.com/default/hello_Serverless/abc123"
}
```

### Redirect
```
GET /default/hello_Serverless/{shortCode}

Response: 301 Redirect → originalUrl
Also increments click counter in both DynamoDB and RDS
```

### Analytics
```
GET /default/hello_Serverless/stats

Response 200:
{
  "urls": [
    {
      "short_code": "abc123",
      "original_url": "https://github.com/sahan201",
      "created_at": "2026-03-01T03:31:34.717Z",
      "total_clicks": 5
    }
  ]
}
```

---

## Database Schema

### DynamoDB — `urls` table
| Attribute      | Type   | Description         |
|----------------|--------|---------------------|
| shortCode (PK) | String | Unique 6-char code  |
| originalUrl    | String | The destination URL |
| createdAt      | String | ISO timestamp       |
| clicks         | Number | Click counter       |
-------------------------------------------------

### RDS PostgreSQL — `url_analytics` table
```sql
CREATE TABLE url_analytics (
  id           SERIAL PRIMARY KEY,
  short_code   VARCHAR(10) UNIQUE NOT NULL,
  original_url TEXT NOT NULL,
  created_at   TIMESTAMP DEFAULT NOW(),
  total_clicks INTEGER DEFAULT 0
);
```

---

## Security Design

```
lambda-sg  →  outbound: all traffic (reaches DynamoDB via VPC endpoint, RDS via sg)
rds-sg     →  inbound: port 5432 from lambda-sg ONLY (not open to internet)
DynamoDB   →  accessed via VPC Gateway Endpoint (never leaves AWS network)
RDS        →  public access: disabled (private subnet only)
Lambda     →  runs in private subnet (no direct inbound from internet)
API Gateway → only public entry point
```

---

## Project Structure

```
url-shortener-serverless/
├── index.mjs          # Lambda function handler
├── README.md          # This file
└── nodejs/            # pg layer dependencies
    └── node_modules/
        └── pg/
```

---

## What I Learned Building This

**Phase 1 — Serverless**
- How Lambda functions work — triggered execution vs always-on servers
- API Gateway routing including path parameters `{shortCode}`
- DynamoDB operations: PutCommand, UpdateCommand, ConditionExpression
- Debugging with CloudWatch logs

**Phase 2 — VPC Networking**
- Designing VPC CIDR blocks and subnet architecture
- Difference between public and private subnets
- How NAT Gateway enables outbound internet from private subnets
- VPC Gateway Endpoints for private AWS service access
- Security Group source-based rules (lambda-sg → rds-sg)

**Phase 3 — Cloud-Native Databases**
- DynamoDB vs RDS — when to use which
- Provisioning RDS in a private subnet with no public access
- Connecting Lambda to RDS using the `pg` client via Lambda Layers
- Dual-database architecture for different access patterns

---

## Author

**Sahan Samidhu Saluwadana**
- GitHub: [github.com/sahan201](https://github.com/sahan201)
- LinkedIn: [linkedin.com/in/sahan-samidhu-72b369341](https://www.linkedin.com/in/sahan-samidhu-72b369341/)
- Email: shansamidhu@gmail.com
