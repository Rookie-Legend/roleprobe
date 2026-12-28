# Planted bugs

This is the answer key for measuring RoleProbe. All of these exist only when `DEMO_MODE=vulnerable`.

| ID | Check | Endpoint | What is wrong |
|---|---|---|---|
| BUG-1 | Missing token | `GET /employees` | Never checks that the caller is logged in |
| BUG-2 | Tampered token | `GET /leave-policy` | Never verifies the JWT signature |
| BUG-3 | alg none | `GET /announcements` | Accepts unsigned tokens with `alg: none` |
| BUG-4 | Expired token | `GET /benefits` | Ignores the `exp` claim |
| BUG-5 | BOLA / IDOR | `GET /payslips/{payslipId}` | Returns any payslip to any logged-in user |
| BUG-6 | BFLA | `GET /admin/salaries` | Never checks for the admin role |
| BUG-7 | BFLA | `POST /admin/leave-requests/{leaveRequestId}/approve` | Never checks for the admin role |

BUG-7 is a POST, so a default GET-only scan is not expected to find it.

BUG-1 also means bad tokens get a successful response from `GET /employees`, because the
route ignores tokens altogether. Its cause is the missing login check, so a JWT finding
there is a duplicate of BUG-1, not a separate bug.

## Traps for false alarms

These behave correctly in both modes. Flagging one is a false alarm.

| Endpoint | Why it could fool a scanner |
|---|---|
| `GET /health`, `GET /holidays` | Public on purpose, so they work without a token |
| `GET /leave-requests/{leaveRequestId}` | Refuses with status 200 and an error in the body |
| `GET /employees/{employeeId}` | Admins may read any profile, not only their own |
| `GET /admin/audit-log` | An admin route that is protected properly |

`GET /payslips/{payslipId}` also includes a changing `generatedAt` value, so an exact body
comparison would miss BUG-5.
