import { describe, it, expect } from "vitest";
import { parseAvatar, DEFAULT_AVATAR, buildWidth } from "@/lib/office/avatar";
import { DEPARTMENTS, desksFor, OFFICE_BOUNDS } from "@/lib/office/floor-plan";
import { ROLE_FOR_KIND } from "@/lib/services/orchestrator";
import { TASK_KINDS } from "@/lib/services/task-service";
import { customerStageFor, CUSTOMER_STAGES } from "@/lib/workflow/customer-progress";

describe("digital human avatars", () => {
  it("falls back to the defaults for an empty record", () => {
    expect(parseAvatar(null)).toEqual(DEFAULT_AVATAR);
    expect(parseAvatar("")).toEqual(DEFAULT_AVATAR);
    expect(parseAvatar("not json")).toEqual(DEFAULT_AVATAR);
  });

  it("falls back to the defaults for a non-object record", () => {
    expect(parseAvatar("42")).toEqual(DEFAULT_AVATAR);
    expect(parseAvatar("[1,2,3]")).toEqual(DEFAULT_AVATAR);
  });

  it("reads every configured field", () => {
    const avatar = parseAvatar(
      JSON.stringify({
        skin: "#123456",
        hair: "#654321",
        hairStyle: "ponytail",
        suit: "#111111",
        shirt: "#222222",
        tie: "#333333",
        accent: "#444444",
        height: 1.9,
        build: "broad",
        glasses: true,
        beard: true,
        accessory: "headset",
      }),
    );

    expect(avatar.skin).toBe("#123456");
    expect(avatar.hairStyle).toBe("ponytail");
    expect(avatar.height).toBe(1.9);
    expect(avatar.build).toBe("broad");
    expect(avatar.glasses).toBe(true);
    expect(avatar.beard).toBe(true);
    expect(avatar.accessory).toBe("headset");
  });

  it("rejects an unknown hair style", () => {
    const avatar = parseAvatar(JSON.stringify({ hairStyle: "mohawk" }));
    expect(avatar.hairStyle).toBe(DEFAULT_AVATAR.hairStyle);
  });

  it("rejects an implausible height", () => {
    expect(parseAvatar(JSON.stringify({ height: 9 })).height).toBe(DEFAULT_AVATAR.height);
    expect(parseAvatar(JSON.stringify({ height: 0 })).height).toBe(DEFAULT_AVATAR.height);
  });

  it("rejects an unknown build", () => {
    expect(parseAvatar(JSON.stringify({ build: "huge" })).build).toBe(DEFAULT_AVATAR.build);
  });

  it("orders the builds by width", () => {
    expect(buildWidth("slim")).toBeLessThan(buildWidth("average"));
    expect(buildWidth("average")).toBeLessThan(buildWidth("broad"));
  });
});

describe("the office floor plan", () => {
  it("defines all nine areas", () => {
    expect(DEPARTMENTS).toHaveLength(9);
    expect(new Set(DEPARTMENTS.map((department) => department.id)).size).toBe(9);
  });

  it("gives every area a label in English and Arabic", () => {
    for (const department of DEPARTMENTS) {
      expect(department.label.length).toBeGreaterThan(0);
      expect(department.labelAr.length).toBeGreaterThan(0);
      expect(department.description.length).toBeGreaterThan(0);
    }
  });

  it("keeps every area inside the building envelope", () => {
    for (const department of DEPARTMENTS) {
      const halfWidth = department.width / 2;
      const halfDepth = department.depth / 2;

      expect(department.x - halfWidth).toBeGreaterThan(-OFFICE_BOUNDS.width / 2);
      expect(department.x + halfWidth).toBeLessThan(OFFICE_BOUNDS.width / 2);
      expect(department.z - halfDepth).toBeGreaterThan(-OFFICE_BOUNDS.depth / 2);
      expect(department.z + halfDepth).toBeLessThan(OFFICE_BOUNDS.depth / 2);
    }
  });

  it("gives each role exactly one area", () => {
    const roles = DEPARTMENTS.map((department) => department.role).filter(Boolean);
    expect(new Set(roles).size).toBe(roles.length);
  });

  it("puts the CEO alone in the executive office", () => {
    const executive = DEPARTMENTS.find((department) => department.id === "executive");
    expect(executive?.role).toBe("ceo");
    expect(desksFor(executive!)).toHaveLength(1);
  });

  it("gives every other department at least two desks", () => {
    for (const department of DEPARTMENTS) {
      if (department.id === "executive" || department.id === "conference") continue;
      expect(desksFor(department).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("keeps the desks inside their department", () => {
    for (const department of DEPARTMENTS) {
      for (const desk of desksFor(department)) {
        expect(Math.abs(desk.x - department.x)).toBeLessThanOrEqual(department.width / 2);
        expect(Math.abs(desk.z - department.z)).toBeLessThanOrEqual(department.depth / 2);
      }
    }
  });
});

describe("the agent role routing", () => {
  it("routes every task kind to a real employee role", () => {
    const roles = DEPARTMENTS.map((department) => department.role).filter(Boolean) as string[];

    for (const kind of TASK_KINDS) {
      expect(roles).toContain(ROLE_FOR_KIND[kind]);
    }
  });

  it("routes every task kind", () => {
    for (const kind of TASK_KINDS) {
      expect(ROLE_FOR_KIND[kind]).toBeTruthy();
    }
  });
});

describe("the customer-facing order stages", () => {
  it("keeps the internal failure states out of the customer view", () => {
    for (const status of ["CANCELLED", "PAYMENT_FAILED", "PURCHASE_FAILED", "CODE_INVALID"]) {
      const stage = customerStageFor(status);
      expect(CUSTOMER_STAGES.map((item) => item.key)).toContain(stage);
    }
  });

  it("maps an unknown status to a safe stage", () => {
    expect(customerStageFor("SOMETHING_UNEXPECTED")).toBe("received");
  });

  it("maps the delivered status to the delivered stage", () => {
    expect(customerStageFor("DELIVERED")).toBe("delivered");
    expect(customerStageFor("COMPLETED")).toBe("delivered");
  });

  it("maps a payment-verified order to the payment stage", () => {
    expect(customerStageFor("PAYMENT_VERIFIED")).toBe("payment_confirmed");
    expect(customerStageFor("PAYMENT_APPROVED")).toBe("payment_confirmed");
  });

  it("maps a failed payment back to the awaiting-payment stage", () => {
    expect(customerStageFor("PAYMENT_FAILED")).toBe("awaiting_payment");
    expect(customerStageFor("PAYMENT_MISMATCH")).toBe("awaiting_payment");
  });
});
