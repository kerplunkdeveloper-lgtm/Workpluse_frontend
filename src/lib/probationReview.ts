export type ProbationEmployee = {
  id?: string;
  status?: string;
  dateOfJoining?: string | Date | null;
  createdAt?: string | Date | null;
};

export const probationReviewDueDate = (
  employee: ProbationEmployee,
  months: number,
): string | null => {
  if (!Number.isInteger(months) || months < 0) return null;
  const source = String(employee.dateOfJoining || employee.createdAt || "").slice(0, 10);
  const parts = source.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return null;
  const [year, month, day] = parts;
  const joiningDate = new Date(Date.UTC(year, month - 1, day));
  if (
    joiningDate.getUTCFullYear() !== year ||
    joiningDate.getUTCMonth() !== month - 1 ||
    joiningDate.getUTCDate() !== day
  ) return null;

  const targetMonth = month - 1 + months;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
};

export const probationReviewsDue = <T extends ProbationEmployee>(
  employees: T[],
  months: number,
  today: string,
): { employee: T; endDate: string }[] => employees
  .filter((employee) => employee.status === "PROBATION")
  .map((employee) => ({ employee, endDate: probationReviewDueDate(employee, months) }))
  .filter((row): row is { employee: T; endDate: string } => Boolean(row.endDate && row.endDate <= today))
  .sort((a, b) => a.endDate.localeCompare(b.endDate));

export const employeesOnProbation = <T extends ProbationEmployee>(
  employees: T[],
  months: number,
): { employee: T; endDate: string | null }[] => employees
  .filter((employee) => employee.status === "PROBATION")
  .map((employee) => ({ employee, endDate: probationReviewDueDate(employee, months) }))
  .sort((a, b) => (a.endDate || "9999-12-31").localeCompare(b.endDate || "9999-12-31"));
