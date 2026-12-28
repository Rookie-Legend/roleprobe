// Prints a working token and an expired token for each demo user.
import { signToken } from "./auth.ts";
import { readSecret } from "./config.ts";
import { createData } from "./data.ts";

const DAY = 24 * 60 * 60;
const secret = readSecret();
const now = Math.floor(Date.now() / 1000);
const data = createData();

const users = data.employees.map(({ id, name, role }) => ({
  name,
  role,
  owns: {
    employee: [id],
    payslip: data.payslips.filter((item) => item.employeeId === id).map((item) => item.id),
    leaveRequest: data.leaveRequests.filter((item) => item.employeeId === id).map((item) => item.id),
  },
  token: signToken({ sub: id, role, exp: now + 30 * DAY }, secret),
  expiredToken: signToken({ sub: id, role, exp: now - DAY }, secret),
}));

console.log(JSON.stringify(users, null, 2));
