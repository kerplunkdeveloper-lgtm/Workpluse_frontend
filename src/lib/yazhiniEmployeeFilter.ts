export type YazhiniEmployee = {
  id: string;
  firstName: string;
  lastName?: string | null;
  employeeCode?: string | null;
  branch?: { id: string; name?: string | null } | null;
  department?: { id: string; name?: string | null } | null;
};

export type EmployeeFilterOption = { id: string; name: string };

export function employeeFilterOptions(employees: YazhiniEmployee[], key: "branch" | "department"): EmployeeFilterOption[] {
  const options = new Map<string, string>();
  for (const employee of employees) {
    const item = employee[key];
    if (item?.id && item.name?.trim()) options.set(item.id, item.name.trim());
  }
  return [...options].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function filterYazhiniEmployees(
  employees: YazhiniEmployee[],
  query: string,
  branchId: string,
  departmentId: string,
): YazhiniEmployee[] {
  const needle = query.trim().toLocaleLowerCase();
  return employees.filter((employee) => {
    if (branchId && employee.branch?.id !== branchId) return false;
    if (departmentId && employee.department?.id !== departmentId) return false;
    if (!needle) return true;
    const haystack = [
      employee.firstName,
      employee.lastName,
      employee.employeeCode,
      employee.branch?.name,
      employee.department?.name,
    ].filter(Boolean).join(" ").toLocaleLowerCase();
    return haystack.includes(needle);
  });
}
