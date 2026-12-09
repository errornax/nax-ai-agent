import { describe, expect, it } from "vitest";
import {
  EMPLOYEE_ROSTER,
  employeeDisplayName,
  employeeInitials,
} from "@/lib/employees/display-name";

describe("employee display names", () => {
  it("gives each role the official English and Arabic name", () => {
    expect(EMPLOYEE_ROSTER.ceo).toEqual({ en: "Naif", ar: "نايف" });
    expect(EMPLOYEE_ROSTER.customer_operations).toEqual({ en: "Afnan", ar: "أفنان" });
    expect(EMPLOYEE_ROSTER.supplier_research).toEqual({ en: "Yasser", ar: "ياسر" });
    expect(EMPLOYEE_ROSTER.purchasing).toEqual({ en: "Salem", ar: "سالم" });
    expect(EMPLOYEE_ROSTER.digital_delivery).toEqual({ en: "Mohammed", ar: "محمد" });
    expect(EMPLOYEE_ROSTER.quality_assurance).toEqual({ en: "Azzouz", ar: "عزوز" });
    expect(EMPLOYEE_ROSTER.finance).toEqual({ en: "Khaled", ar: "خالد" });
  });

  it("uses the role, not the stored name, for the seven employees", () => {
    expect(employeeDisplayName("ceo", "en", "Stored Name")).toBe("Naif");
    expect(employeeDisplayName("ceo", "ar", "Stored Name")).toBe("نايف");
    expect(employeeDisplayName("finance", "en")).toBe("Khaled");
    expect(employeeDisplayName("finance", "ar")).toBe("خالد");
    expect(employeeDisplayName("quality_assurance", "ar")).toBe("عزوز");
    expect(employeeDisplayName("digital_delivery", "en")).toBe("Mohammed");
  });

  it("keeps an unknown employee's own stored name", () => {
    expect(employeeDisplayName("visitor", "ar", "Lina Haddad")).toBe("Lina Haddad");
    expect(employeeDisplayName(null, "en", "Lina Haddad")).toBe("Lina Haddad");
    expect(employeeDisplayName(undefined, "en", null)).toBe("");
  });

  it("builds a short mark from the displayed name", () => {
    expect(employeeInitials("Naif")).toBe("N");
    expect(employeeInitials("نايف")).toBe("ن");
  });
});