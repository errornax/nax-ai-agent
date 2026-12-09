/**
 * The prepare route must attribute the delivery to the signed-in employee.
 *
 * `deliveries.execute` is not a delivery authorisation, and the user id is
 * not an employee id. The route resolves the linked employee and passes
 * that id through. These tests use the isolated database only.
 */

import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSessionToken, CSRF_COOKIE_NAME, CSRF_HEADER_NAME, SESSION_COOKIE_NAME } from "@/modules/auth/session";
import { recordDecision } from "@/lib/services/approval-service";
import {
  recordActivationCode,
  recordInspection,
  QUALITY_CHECKS,
} from "@/lib/services/delivery-service";
import { createOrder, transitionOrder } from "@/lib/services/order-service";
import { verifyPayment } from "@/lib/services/payment-service";
import { createPurchaseRequest, recordPurchaseExecution } from "@/lib/services/procurement-service";
import { TEST_ADMIN_EMAIL, TEST_ADMIN_EMPLOYEE_ID } from "../scripts/test-fixtures";

const cookieJar: Array<{ name: string; value: string }> = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const found = cookieJar.find((entry) => entry.name === name);
      return found ? { name, value: found.value } : undefined;
    },
    set: () => undefined,
    delete: () => undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const { POST } = await import("@/app/api/deliveries/prepare/route");

const ADMIN_ID = TEST_ADMIN_EMPLOYEE_ID;
const orderIds: string[] = [];
let emailCounter = 0;

function nextEmail(): string {
  emailCounter += 1;
  return `prepare-route-${emailCounter}-${Date.now()}@delivery-gate.invalid`;
}

async function signIn(userId: string): Promise<void> {
  const sessionId = `sess-prepare-${userId}-${Date.now()}`;
  const token = await createSessionToken({
    userId,
    email: "actor@delivery-gate.invalid",
    name: "Prepare Actor",
    role: "SUPER_ADMIN",
    sessionId,
  });

  await prisma.session.create({
    data: {
      id: sessionId,
      userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  cookieJar.length = 0;
  cookieJar.push({ name: SESSION_COOKIE_NAME, value: token });
}

async function buildAuthorisedOrder(): Promise<string> {
  const supplier = await prisma.supplier.findFirst();
  const product = await prisma.product.findFirst();
  if (!supplier || !product) {
    throw new Error("The test database needs a supplier and a product.");
  }

  const created = await createOrder({
    customer: {
      name: "Prepare Route Customer",
      email: nextEmail(),
      phone: "+966500000009",
    },
    items: [{ productId: product.id, name: product.name, unitPrice: 100, quantity: 1 }],
    paymentProvider: "urpay",
  });
  orderIds.push(created.id);

  const order = await prisma.order.findUnique({
    where: { id: created.id },
    include: { payments: true },
  });
  const payment = order?.payments[0];
  if (!payment) throw new Error("The order was created without a payment record.");

  await transitionOrder(created.id, "ORDER_VALIDATED", { actorId: ADMIN_ID });
  await transitionOrder(created.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: ADMIN_ID });
  await transitionOrder(created.id, "TRANSFER_REPORTED", { actorId: ADMIN_ID });
  await verifyPayment(payment.id, {
    gatewayReference: `GW-ROUTE-${created.id}`,
    verificationMethod: "gateway_api_callback",
    actorId: ADMIN_ID,
  });
  await recordDecision({
    orderId: created.id,
    stage: "payment_approval",
    decision: "approve",
    actorId: ADMIN_ID,
    actorRole: "SUPER_ADMIN",
    reason: "Prepare-route test: approve the payment.",
  });

  const purchase = await createPurchaseRequest({
    orderId: created.id,
    supplierId: supplier.id,
    productId: product.id,
    quantity: 1,
    unitCost: 60,
    externalProductId: product.sku,
    rationale: "Prepare-route test purchase",
    requestedById: ADMIN_ID,
  });
  await recordDecision({
    orderId: created.id,
    stage: "purchase_approval",
    decision: "approve",
    actorId: ADMIN_ID,
    actorRole: "SUPER_ADMIN",
    reason: "Prepare-route test: approve the purchase.",
  });
  await recordPurchaseExecution({
    purchaseRequestId: purchase.requestId,
    externalReference: `TEST-REF-${created.id}`,
    actorId: ADMIN_ID,
  });
  await recordInspection({
    orderId: created.id,
    inspectorId: ADMIN_ID,
    checks: QUALITY_CHECKS.map((check) => ({ key: check.key, passed: true })),
    notes: "Prepare-route test inspection",
  });
  await recordActivationCode({
    orderId: created.id,
    productId: product.id,
    code: `TEST-CODE-${created.id}`,
    actorId: ADMIN_ID,
    source: "recorded_purchase_result",
  });
  await recordDecision({
    orderId: created.id,
    stage: "delivery_authorization",
    decision: "approve",
    actorId: ADMIN_ID,
    actorRole: "SUPER_ADMIN",
    reason: "Prepare-route test: authorise delivery.",
  });

  return created.id;
}

async function callPrepare(orderId: string) {
  const csrf = "prepare-route-csrf-token";
  const request = new NextRequest("http://localhost:3000/api/deliveries/prepare", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: `${CSRF_COOKIE_NAME}=${csrf}`,
      [CSRF_HEADER_NAME]: csrf,
    },
    body: JSON.stringify({ orderId }),
  });

  const response = await POST(request);
  const body = (await response.json()) as { ok?: boolean; error?: string };
  return { status: response.status, body };
}

describe("delivery prepare route actor", () => {
  beforeEach(() => {
    cookieJar.length = 0;
  });

  afterAll(async () => {
    if (orderIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    await prisma.user.deleteMany({ where: { email: { contains: "unlinked-" } } });
    await prisma.customer.deleteMany({
      where: { email: { endsWith: "@delivery-gate.invalid" } },
    });
    await prisma.$disconnect();
  });

  it("attributes the queued delivery to the authenticated employee", async () => {
    const admin = await prisma.user.findUnique({ where: { email: TEST_ADMIN_EMAIL } });
    expect(admin?.employeeId).toBe(ADMIN_ID);
    await signIn(admin!.id);

    const orderId = await buildAuthorisedOrder();
    const response = await callPrepare(orderId);

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);

    const prepared = await prisma.auditLog.findFirst({
      where: { orderId, action: "delivery.prepared" },
    });
    const queued = await prisma.auditLog.findFirst({
      where: { orderId, action: "email.queued" },
    });
    expect(prepared?.actorId).toBe(ADMIN_ID);
    expect(queued?.actorId).toBe(ADMIN_ID);
    expect(await prisma.emailDispatch.count({ where: { orderId, status: "sent" } })).toBe(0);
  });

  it("refuses an account that is not linked to an employee and prepares nothing", async () => {
    const role = await prisma.role.findUnique({ where: { name: "SUPER_ADMIN" } });
    const unlinked = await prisma.user.create({
      data: {
        email: `unlinked-${Date.now()}@delivery-gate.invalid`,
        name: "Unlinked Operator",
        passwordHash: "not-used",
        roleId: role!.id,
        employeeId: null,
        active: true,
      },
    });
    await signIn(unlinked.id);

    const orderId = await buildAuthorisedOrder();
    const before = await prisma.delivery.count({ where: { orderId } });
    const response = await callPrepare(orderId);

    expect(response.status).toBe(403);
    expect(await prisma.delivery.count({ where: { orderId } })).toBe(before);
    expect(
      await prisma.auditLog.count({ where: { orderId, action: "delivery.prepared" } }),
    ).toBe(0);
  });
});
