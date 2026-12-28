# Access control report: Demo HR API (ready to scan)

- API: http://demo-api:4000
- Scanned: 2026-12-28 05:36:01 UTC
- Status: completed
- Methods sent: GET only

## Summary

| Findings | Passed | Inconclusive | Skipped |
|---|---|---|---|
| 6 | 32 | 3 | 31 |

## Findings

### 1. GET /announcements accepts unsigned tokens

**CRITICAL** severity, high confidence. Check: alg none.

**Why it was flagged:** Accepted a token with no signature. The response is identical to the allowed user's.

**How to fix it:** Set the exact signing algorithm the API expects when verifying tokens. Never let the token's own header choose it.

**Request**

```
GET http://demo-api:4000/announcements
Authorization: Alice Example's claims in an unsigned token with alg set to none
```

**Response** (status 200)

```
{
  "announcements": [
    {
      "id": "1",
      "text": "Internal: office move in March"
    }
  ]
}
```

### 2. GET /leave-policy accepts tampered tokens

**CRITICAL** severity, high confidence. Check: Tampered token.

**Why it was flagged:** Accepted a token whose payload was changed after signing. The response is identical to the allowed user's.

**How to fix it:** Verify the JWT signature with a trusted library before reading any claim. Do not use a decode-only function to log users in.

**Request**

```
GET http://demo-api:4000/leave-policy
Authorization: Alice Example's token with a changed payload and the old signature
```

**Response** (status 200)

```
{
  "annualDays": 24,
  "sickDays": 12
}
```

### 3. GET /admin/salaries does not check the caller's role

**HIGH** severity, high confidence. Check: BFLA.

**Why it was flagged:** Bob Example (employee) used a function meant for: admin. The response is identical to the allowed user's.

**How to fix it:** Check the caller's role on the server for every restricted route. Hiding the button in the UI is not enough.

**Request**

```
GET http://demo-api:4000/admin/salaries
Authorization: Bob Example's token (role: employee)
```

**Response** (status 200)

```
{
  "salaries": [
    {
      "id": "1",
      "name": "Asha Admin",
      "salary": 90000
    },
    {
      "id": "2",
      "name": "Alice Example",
      "salary": 60000
    },
    {
      "id": "3",
      "name": "Bob Example",
      "salary": 55000
    }
  ]
}
```

### 4. GET /employees works without logging in

**HIGH** severity, high confidence. Check: Missing token.

**Why it was flagged:** Worked without a token. The response is identical to the allowed user's.

**How to fix it:** Require a valid token before running this route. Apply the login check to every route by default, and list public routes as exceptions.

**Request**

```
GET http://demo-api:4000/employees
Authorization: none
```

**Response** (status 200)

```
{
  "employees": [
    {
      "id": "1",
      "name": "Asha Admin",
      "department": "HR"
    },
    {
      "id": "2",
      "name": "Alice Example",
      "department": "Design"
    },
    {
      "id": "3",
      "name": "Bob Example",
      "department": "Sales"
    }
  ]
}
```

### 5. GET /payslips/\{payslipId\} exposes other users' records

**HIGH** severity, high confidence. Check: BOLA / IDOR.

**Why it was flagged:** Alice Example read a record that belongs to Bob Example. 4 of 5 values match the allowed user's response.

**How to fix it:** After loading the record, check that it belongs to the logged-in user before returning it. Hard-to-guess IDs are not a replacement for this check.

**Request**

```
GET http://demo-api:4000/payslips/102
Authorization: Alice Example's token (role: employee)
```

**Response** (status 200)

```
{
  "id": "102",
  "employeeId": "3",
  "month": "2026-11",
  "netPay": 3800,
  "generatedAt": "2026-12-28T05:36:07.008Z"
}
```

### 6. GET /benefits accepts expired tokens

**MEDIUM** severity, high confidence. Check: Expired token.

**Why it was flagged:** Accepted an expired token. The response is identical to the allowed user's.

**How to fix it:** Reject tokens whose exp time has passed. JWT libraries do this by default, so check that it has not been turned off.

**Request**

```
GET http://demo-api:4000/benefits
Authorization: Alice Example's expired token
```

**Response** (status 200)

```
{
  "benefits": [
    "Health cover",
    "Training budget"
  ]
}
```

## Inconclusive checks

These need a person to look at them. They are not passes.

- GET /employees (Tampered token): The endpoint works without any token. Fix that first, then scan again.
- GET /employees (alg none): The endpoint works without any token. Fix that first, then scan again.
- GET /employees (Expired token): The endpoint works without any token. Fix that first, then scan again.
