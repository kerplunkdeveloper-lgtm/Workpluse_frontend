import { describe, expect, it } from "vitest";
import { employeeFilterOptions, filterYazhiniEmployees, type YazhiniEmployee } from "./yazhiniEmployeeFilter";

const employees: YazhiniEmployee[] = [
  { id: "e1", firstName: "Vignesh", lastName: "Kumar", employeeCode: "EMP-101", branch: { id: "b1", name: "Chennai" }, department: { id: "d1", name: "Engineering" } },
  { id: "e2", firstName: "Aishwarya", lastName: "Kumar", employeeCode: "EMP-1560", branch: { id: "b2", name: "Bengaluru" }, department: { id: "d2", name: "People" } },
  { id: "e3", firstName: "Meera", lastName: "Rao", employeeCode: "EMP-301", branch: { id: "b1", name: "Chennai" }, department: { id: "d2", name: "People" } },
];

describe("Yazhini employee search and filters", () => {
  it("searches by name, employee code, branch, and department", () => {
    expect(filterYazhiniEmployees(employees, "Vignesh", "", "").map((e) => e.id)).toEqual(["e1"]);
    expect(filterYazhiniEmployees(employees, "EMP-1560", "", "").map((e) => e.id)).toEqual(["e2"]);
    expect(filterYazhiniEmployees(employees, "Chennai", "", "").map((e) => e.id)).toEqual(["e1", "e3"]);
    expect(filterYazhiniEmployees(employees, "People", "", "").map((e) => e.id)).toEqual(["e2", "e3"]);
  });

  it("combines branch and department filters and returns no stale selected row", () => {
    expect(filterYazhiniEmployees(employees, "", "b1", "d2").map((e) => e.id)).toEqual(["e3"]);
    expect(filterYazhiniEmployees(employees, "Vignesh", "b2", "")).toEqual([]);
  });

  it("builds deduplicated, alphabetically sorted filter choices", () => {
    expect(employeeFilterOptions(employees, "branch")).toEqual([{ id: "b2", name: "Bengaluru" }, { id: "b1", name: "Chennai" }]);
    expect(employeeFilterOptions(employees, "department")).toEqual([{ id: "d1", name: "Engineering" }, { id: "d2", name: "People" }]);
  });
});
