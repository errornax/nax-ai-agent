import { describe, it, expect } from "vitest";
import { parseAvatar, DEFAULT_AVATAR, buildWidth } from "@/lib/office/avatar";
import { appearanceFor } from "@/lib/office/appearance";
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

  it("reads the Saudi garment fields", () => {
    const avatar = parseAvatar(
      JSON.stringify({
        garment: "abaya",
        headwear: "none",
        openAbaya: true,
        innerGarment: "#123123",
      }),
    );

    expect(avatar.garment).toBe("abaya");
    expect(avatar.headwear).toBe("none");
    expect(avatar.openAbaya).toBe(true);
    expect(avatar.innerGarment).toBe("#123123");
  });

  it("rejects an unknown garment and head covering", () => {
    const avatar = parseAvatar(
      JSON.stringify({ garment: "spacesuit", headwear: "helmet" }),
    );
    expect(avatar.garment).toBe(DEFAULT_AVATAR.garment);
    expect(avatar.headwear).toBe(DEFAULT_AVATAR.headwear);
  });
});

describe("the office appearance", () => {
  it("dresses an employee in a thobe with a head covering", () => {
    const appearance = appearanceFor("emp-ceo", JSON.stringify({ hairStyle: "short" }));

    expect(appearance.garment).toBe("thobe");
    expect(["shemagh", "ghutra"]).toContain(appearance.headwear);
  });

  it("dresses an employee with long hair in an abaya", () => {
    const appearance = appearanceFor("emp-x", JSON.stringify({ hairStyle: "long" }));

    expect(appearance.garment).toBe("abaya");
    expect(appearance.headwear).toBe("none");
  });

  it("keeps the employee's own skin tone, height and build", () => {
    const appearance = appearanceFor(
      "emp-x",
      JSON.stringify({ skin: "#abcdef", height: 1.91, build: "broad", glasses: true }),
    );

    expect(appearance.skin).toBe("#abcdef");
    expect(appearance.height).toBe(1.91);
    expect(appearance.build).toBe("broad");
    expect(appearance.glasses).toBe(true);
  });

  it("gives the same employee the same appearance every time", () => {
    const avatar = JSON.stringify({ hairStyle: "short" });

    expect(appearanceFor("emp-ceo", avatar)).toEqual(appearanceFor("emp-ceo", avatar));
  });

  it("gives different employees different clothing", () => {
    const avatar = JSON.stringify({ hairStyle: "short" });

    const appearances = ["emp-a", "emp-b", "emp-c", "emp-d", "emp-e"].map((id) =>
      appearanceFor(id, avatar),
    );
    const colours = new Set(appearances.map((appearance) => appearance.garmentColour));

    expect(colours.size).toBeGreaterThan(1);
  });

  it("never produces a glowing or neon garment colour", () => {
    const avatar = JSON.stringify({ hairStyle: "short" });

    for (const id of ["emp-a", "emp-b", "emp-c", "emp-d", "emp-e", "emp-f", "emp-g"]) {
      const colour = appearanceFor(id, avatar).garmentColour;

      // A neon colour would have a saturated blue or green channel far above
      // its red channel. These are all warm, muted neutrals.
      expect(colour).toMatch(/^#[0-9a-f]{6}$/i);
      const r = parseInt(colour.slice(1, 3), 16);
      const b = parseInt(colour.slice(5, 7), 16);
      expect(Math.abs(r - b)).toBeLessThan(90);
    }
  });
});

describe("the office floor plan", () => {
  it("defines all eleven areas", () => {
    expect(DEPARTMENTS).toHaveLength(11);
    expect(new Set(DEPARTMENTS.map((department) => department.id)).size).toBe(11);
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

  it("has an area for every employee role in the company", () => {
    const roles = DEPARTMENTS.map((department) => department.role).filter(Boolean) as string[];

    for (const role of [
      "ceo",
      "customer_operations",
      "supplier_research",
      "purchasing",
      "digital_delivery",
      "quality_assurance",
      "finance",
    ]) {
      expect(roles).toContain(role);
    }
  });

  it("puts the CEO alone in the executive office", () => {
    const executive = DEPARTMENTS.find((department) => department.id === "executive");
    expect(executive?.role).toBe("ceo");
    expect(desksFor(executive!)).toHaveLength(1);
  });

  it("gives every employee workspace exactly one desk", () => {
    const workspaces = DEPARTMENTS.filter((department) => department.kind === "workspace");
    expect(workspaces).toHaveLength(7);
    for (const department of workspaces) {
      expect(desksFor(department)).toHaveLength(1);
    }
  });

  it("keeps computer desks out of the shared rooms", () => {
    for (const department of DEPARTMENTS) {
      if (department.kind === "workspace") continue;
      expect(desksFor(department)).toHaveLength(0);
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

  it("does not overlap any two areas", () => {
    for (let i = 0; i < DEPARTMENTS.length; i += 1) {
      for (let j = i + 1; j < DEPARTMENTS.length; j += 1) {
        const a = DEPARTMENTS[i];
        const b = DEPARTMENTS[j];
        const overlapsX = Math.abs(a.x - b.x) < (a.width + b.width) / 2;
        const overlapsZ = Math.abs(a.z - b.z) < (a.depth + b.depth) / 2;

        expect(overlapsX && overlapsZ).toBe(false);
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
