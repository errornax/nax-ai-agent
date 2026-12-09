import { beforeEach, describe, expect, it, vi } from "vitest";

const permission = vi.hoisted(() => vi.fn());
const csrf = vi.hoisted(() => vi.fn(() => true));
const recover = vi.hoisted(() => vi.fn());
const list = vi.hoisted(() => vi.fn());
const employee = vi.hoisted(() => vi.fn(async () => "emp-1"));
const access = vi.hoisted(() => ({ view: true, execute: true }));

vi.mock("@/modules/auth/guards", () => ({
  enforceApiPermission: permission,
}));

vi.mock("@/modules/auth/csrf", () => ({
  validateCsrfPair: csrf,
  readCsrfCookie: () => "cookie-token",
}));

vi.mock("@/lib/services/email-service", () => ({
  recoverInFlightDispatch: recover,
  listInFlightDispatches: list,
  EmailError: class EmailError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "EmailError";
    }
  },
}));

vi.mock("@/lib/services/actor", () => ({
  resolveEmployeeId: employee,
}));

const { GET, POST } = await import("@/app/api/deliveries/email-recovery/route");

function request(body: unknown, header: string | null = "cookie-token"): Request {
  return new Request("http://localhost/api/deliveries/email-recovery", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(header ? { "x-nexus-csrf": header } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("email recovery route", () => {
  beforeEach(() => {
    access.view = true;
    access.execute = true;
    csrf.mockReset();
    csrf.mockReturnValue(true);
    employee.mockReset();
    employee.mockResolvedValue("emp-1");
    recover.mockReset();
    list.mockReset();
    list.mockResolvedValue([
      {
        id: "mail-1",
        orderId: "ord-1",
        orderReference: "NAX-1",
        status: "sending",
        codeCount: 1,
        createdAt: new Date("2026-11-29T00:00:00.000Z"),
      },
    ]);
    permission.mockImplementation(async (name: string) => {
      if (name === "deliveries.view" && !access.view) {
        return Response.json({ error: "You do not have permission to do that." }, { status: 403 });
      }
      if (name === "deliveries.execute" && !access.execute) {
        return Response.json({ error: "You do not have permission to do that." }, { status: 403 });
      }
      return {
        userId: "user-1",
        email: "operator@example.com",
        name: "Operator",
        role: "SUPER_ADMIN",
        sessionId: "sess-1",
        permissions: [],
      };
    });
  });

  it("lists stale sending dispatches without a message body", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      dispatches: Array<{ id: string; body?: string }>;
      explanation: string;
    };
    expect(payload.dispatches).toEqual([
      {
        id: "mail-1",
        orderId: "ord-1",
        orderReference: "NAX-1",
        status: "sending",
        codeCount: 1,
        createdAt: "2026-11-29T00:00:00.000Z",
      },
    ]);
    expect(payload.dispatches[0]?.body).toBeUndefined();
    expect(payload.explanation).toMatch(/may already have accepted/);
    expect(recover).not.toHaveBeenCalled();
  });

  it("refuses the list without the delivery view permission", async () => {
    access.view = false;
    const response = await GET();
    expect(response.status).toBe(403);
    expect(list).not.toHaveBeenCalled();
  });

  it("refuses a recovery without a matching CSRF token", async () => {
    csrf.mockReturnValue(false);
    const response = await POST(request({ dispatchId: "mail-1" }));
    expect(response.status).toBe(403);
    expect(recover).not.toHaveBeenCalled();
  });

  it("refuses a recovery without the delivery execute permission", async () => {
    access.execute = false;
    const response = await POST(request({ dispatchId: "mail-1" }));
    expect(response.status).toBe(403);
    expect(recover).not.toHaveBeenCalled();
  });

  it("records one unknown outcome when two recovery requests arrive together", async () => {
    let status = "sending";
    let chain = Promise.resolve();
    recover.mockImplementation((dispatchId: string) => {
      const run = chain.then(async () => {
        expect(dispatchId).toBe("mail-1");
        if (status !== "sending") return { status, changed: false };
        status = "unknown";
        return { status: "unknown", changed: true };
      });
      chain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    });

    const [first, second] = await Promise.all([
      POST(request({ dispatchId: "mail-1" })),
      POST(request({ dispatchId: "mail-1" })),
    ]);
    const payloads = await Promise.all([first.json(), second.json()]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(payloads.filter((payload) => payload.changed)).toHaveLength(1);
    expect(payloads.every((payload) => String(payload.explanation).includes("may already have accepted"))).toBe(true);
    expect(recover).toHaveBeenCalledTimes(2);
    expect(recover).toHaveBeenCalledWith("mail-1", "emp-1");
  });
});
