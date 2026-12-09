/**
 * Buy one of the four Claude Code plans.
 *
 * The price, duration and session limit come from the published plan list.
 * The order is unpaid. No activation code is created and no amount is charged.
 */

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { moneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { planById, textFor } from "@/lib/storefront/nax-offering";
import { INITIAL_STATUS } from "@/lib/workflow/order-state-machine";
import { transitionOrder } from "@/lib/services/order-service";
import { ensureOrderIntakeTask } from "@/lib/workflow/order-intake";
import { deliverNewOrderNotice, recordNewOrderNotice } from "@/lib/email/new-order-notice";
import { notifyAdministrator } from "@/lib/services/notification-service";
import { planSku } from "@/lib/workflow/subscription-sale";
import type { OrderTx } from "@/lib/services/order-write-lock";

export const MANUAL_FULFILMENT_SUPPLIER_ID = "nax-manual-fulfilment";

const PLAN_IDS = ["daily", "monthly-basic", "monthly-advanced", "monthly-professional"] as const;

export const PlanCheckoutSchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  phone: z.string().trim().min(8, "Please enter a phone number.").max(40),
  planId: z.enum(PLAN_IDS),
  paymentMethodId: z.string().trim().min(1).max(80).nullable().optional(),
  idempotencyKey: z.string().trim().min(8).max(80),
});

export class PlanCheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanCheckoutError";
  }
}

export interface PlanCheckoutResult {
  orderId: string;
  reference: string;
  accessCode: string;
  totalAmount: string;
  currency: string;
  created: boolean;
}

function referenceCandidate(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let suffix = "";
  for (const byte of bytes) suffix += alphabet[byte % alphabet.length];
  return `NX-${new Date().getFullYear()}-${suffix}`;
}

function accessCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) code += alphabet[bytes[i]! % alphabet.length];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

async function ensurePlanProduct(tx: OrderTx, planId: (typeof PLAN_IDS)[number]) {
  const plan = planById(planId);
  if (!plan) throw new PlanCheckoutError("That plan is not for sale.");
  const price = moneyString(plan.priceSar);
  const sku = planSku(plan.id);
  const title = textFor("en", plan.name);

  await tx.supplier.upsert({
    where: { id: MANUAL_FULFILMENT_SUPPLIER_ID },
    update: { active: true },
    create: {
      id: MANUAL_FULFILMENT_SUPPLIER_ID,
      name: "Manual subscription fulfilment",
      baseUrl: "manual://nax-subscription",
      contactEmail: null,
      active: true,
    },
  });

  const product = await tx.product.upsert({
    where: { supplierId_sku: { supplierId: MANUAL_FULFILMENT_SUPPLIER_ID, sku } },
    update: {
      name: title,
      durationDays: plan.durationDays,
      maxConcurrentSessions: plan.concurrentSessions,
      active: true,
      description: "No supplier cost is recorded. The storefront price is the customer price.",
    },
    create: {
      supplierId: MANUAL_FULFILMENT_SUPPLIER_ID,
      name: title,
      sku,
      category: "subscription",
      description: "No supplier cost is recorded. The storefront price is the customer price.",
      unitPrice: "0.00",
      currency: "SAR",
      durationDays: plan.durationDays,
      maxConcurrentSessions: plan.concurrentSessions,
      active: true,
    },
  });

  const storefront = await tx.storefrontProduct.upsert({
    where: { slug: sku },
    update: {
      title,
      sellingPrice: price,
      shortDescription: textFor("en", plan.description),
      description: textFor("en", plan.description),
      active: true,
      inStock: true,
      productType: "manual",
    },
    create: {
      productId: product.id,
      slug: sku,
      title,
      shortDescription: textFor("en", plan.description),
      description: textFor("en", plan.description),
      category: "subscription",
      sellingPrice: price,
      currency: "SAR",
      productType: "manual",
      inStock: true,
      active: true,
    },
  });

  return { plan, product, storefront, price, title };
}

export async function placePlanOrder(raw: unknown): Promise<PlanCheckoutResult> {
  const parsed = PlanCheckoutSchema.safeParse(raw);
  if (!parsed.success) {
    throw new PlanCheckoutError(parsed.error.issues[0]?.message ?? "Invalid checkout details.");
  }
  const input = parsed.data;
  const plan = planById(input.planId);
  if (!plan) throw new PlanCheckoutError("That plan is not for sale.");

  let account: { id: string; name: string; active: boolean } | null = null;
  if (input.paymentMethodId) {
    account = await prisma.transferAccount.findUnique({
      where: { id: input.paymentMethodId },
      select: { id: true, name: true, active: true },
    });
    if (!account || !account.active) {
      throw new PlanCheckoutError("Choose an active transfer account.");
    }
  }

  const marker = `idem:${input.idempotencyKey}`;
  const placed = await prisma.$transaction(
    async (tx) => {
      const replay = await tx.order.findFirst({
        where: { internalNotes: { contains: marker } },
        include: { tracking: true },
      });
      if (replay?.tracking) {
        return {
          created: false as const,
          orderId: replay.id,
          reference: replay.reference,
          accessCode: replay.tracking.accessCode,
          totalAmount: moneyString(replay.totalAmount),
          currency: replay.currency,
        };
      }

      const catalog = await ensurePlanProduct(tx, input.planId);
      const customer = await tx.customer.upsert({
        where: { email: input.email.toLowerCase() },
        update: { name: input.name, phone: input.phone },
        create: {
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone,
          status: "active",
        },
      });

      let reference = referenceCandidate();
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const taken = await tx.order.findUnique({ where: { reference }, select: { id: true } });
        if (!taken) break;
        reference = referenceCandidate();
      }

      const order = await tx.order.create({
        data: {
          reference,
          customerId: customer.id,
          status: INITIAL_STATUS,
          currency: "SAR",
          totalAmount: catalog.price,
          expectedAmount: catalog.price,
          internalNotes: `plan:${input.planId}\n${marker}`,
          items: {
            create: {
              productId: catalog.product.id,
              name: catalog.title,
              unitPrice: catalog.price,
              quantity: 1,
            },
          },
          storefrontItems: {
            create: {
              storefrontItemId: catalog.storefront.id,
              productId: catalog.storefront.id,
              title: catalog.title,
              quantity: 1,
              unitPrice: catalog.price,
              totalPrice: catalog.price,
            },
          },
          payments: {
            create: {
              provider: "bank_transfer",
              amount: catalog.price,
              currency: "SAR",
              status: "UNPAID",
              transferAccountId: account?.id ?? null,
            },
          },
        },
      });

      let code = accessCode();
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const taken = await tx.orderTracking.findUnique({ where: { accessCode: code }, select: { id: true } });
        if (!taken) break;
        code = accessCode();
      }
      const tracking = await tx.orderTracking.create({
        data: { orderId: order.id, accessCode: code },
      });

      await writeAuditLog(
        {
          entityType: "Order",
          entityId: order.id,
          orderId: order.id,
          action: "storefront.order_placed",
          detail: {
            reference,
            totalAmount: catalog.price,
            currency: "SAR",
            planId: input.planId,
            paymentMethod: account?.name ?? null,
            customerEmail: customer.email,
          },
        },
        tx,
      );

      await transitionOrder(order.id, "ORDER_VALIDATED", { actorId: null, tx });
      await transitionOrder(order.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: null, tx });
      await ensureOrderIntakeTask(tx, { orderId: order.id, reference });
      await recordNewOrderNotice(tx, {
        orderId: order.id,
        reference,
        customerName: input.name,
        packages: [catalog.title],
        amount: catalog.price,
        currency: "SAR",
        createdAt: order.createdAt.toISOString(),
      });

      return {
        created: true as const,
        orderId: order.id,
        reference,
        accessCode: tracking.accessCode,
        totalAmount: catalog.price,
        currency: "SAR",
        customerName: input.name,
        customerEmail: customer.email,
        phone: input.phone,
        planName: catalog.title,
        paymentMethod: account?.name ?? "",
        createdAt: order.createdAt.toISOString(),
      };
    },
    { maxWait: 8000, timeout: 20000 },
  );

  if (placed.created) {
    try {
      await notifyAdministrator({
        event: "order_placed",
        orderId: placed.orderId,
        entityId: placed.orderId,
        summary: `Order ${placed.reference}: ${placed.customerName} requested ${placed.planName} for ${placed.totalAmount} SAR.`,
        detail: {
          reference: placed.reference,
          customerName: placed.customerName,
          customerEmail: placed.customerEmail,
          phone: placed.phone,
          plan: placed.planName,
          amount: placed.totalAmount,
          currency: placed.currency,
          paymentMethod: placed.paymentMethod,
          createdAt: placed.createdAt,
        },
      });
    } catch (error) {
      logger.error("New order notification was not recorded", {
        orderId: placed.orderId,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
    try {
      await deliverNewOrderNotice(placed.orderId);
    } catch (error) {
      logger.error("New order email was not sent", {
        orderId: placed.orderId,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
  }

  return {
    orderId: placed.orderId,
    reference: placed.reference,
    accessCode: placed.accessCode,
    totalAmount: placed.totalAmount,
    currency: placed.currency,
    created: placed.created,
  };
}
