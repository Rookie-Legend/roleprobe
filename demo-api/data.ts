// All people and figures here are made up.

export type Role = "admin" | "employee";

export interface Employee {
  id: string;
  name: string;
  role: Role;
  department: string;
  homeAddress: string;
  salary: number;
}

export interface Payslip {
  id: string;
  employeeId: string;
  month: string;
  netPay: number;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  reason: string;
  status: "pending" | "approved";
}

const seed = {
  employees: [
    { id: "1", name: "Asha Admin", role: "admin", department: "HR", homeAddress: "1 Sample Street", salary: 90000 },
    { id: "2", name: "Alice Example", role: "employee", department: "Design", homeAddress: "2 Sample Street", salary: 60000 },
    { id: "3", name: "Bob Example", role: "employee", department: "Sales", homeAddress: "3 Sample Street", salary: 55000 },
  ] as Employee[],
  payslips: [
    { id: "101", employeeId: "2", month: "2026-11", netPay: 4100 },
    { id: "102", employeeId: "3", month: "2026-11", netPay: 3800 },
  ] as Payslip[],
  leaveRequests: [
    { id: "201", employeeId: "2", reason: "Medical appointment", status: "pending" },
    { id: "202", employeeId: "3", reason: "Family event", status: "pending" },
  ] as LeaveRequest[],
};

export type Data = typeof seed;

/** Each server gets its own copy, so changes in one test cannot affect another. */
export function createData(): Data {
  return structuredClone(seed);
}
