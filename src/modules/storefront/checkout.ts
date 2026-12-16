/**
 * Checkout.
 *
 * Placing an order creates the order, its line items and a tracking record.
 *
 * The order is created with status `placed` and an UNPAID payment. It is
 * never marked paid automatically — payment verification is a separate,
 * explicitly-authorised step performed later in the workflow.
 */

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { moneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { getCart, validateCart } from "./cart";
import { INITIAL_STATUS } from "@/lib/workflow/order-state-machine";
import { transitionOrder } from "@/lib/services/order-service";
import type { OrderTx } from "@/lib/services/order-write-lock";
import {
  ensureOrderIntakeTask,
  findCheckoutReplay,
  lockCheckoutCart,
} from "@/lib/workflow/order-intake";
import { deliverNewOrderNotice, recordNewOrderNotice } from "@/lib/email/new-order-notice";
import { verifyOTP, invalidateOTP } from "@/lib/services/email-verification";

export const CheckoutSchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  phone: z.string().trim().max(40).optional(),
  paymentMethodId: z.string().trim().min(1).max(80).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  otp: z.string().trim().length(6, "Verification code must be 6 digits."),
});

export type CheckoutInput = z.infer<typeof CheckoutSchema>;

export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutError";
  }
}

/** Generate a unique, human-readable order reference. */
async function generateReference(tx: OrderTx): Promise<string> {
  const year = new Date().getFullYear();
  const count = await tx.order.count();
  return `NX-${year}-${String(count + 1).padStart(6, "0")}`;
}

/** Generate a short tracking access code. */
function generateAccessCode(): string {
  // Ambiguous characters are excluded so the code can be read over the phone.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export interface CheckoutResult {
  orderId: string;
  reference: string;
  accessCode: string;
  totalAmount: string;
  currency: string;
  itemCount: number;
}

/**
 * Place an order from the current cart.
 *
 * Throws `CheckoutError` when the cart is empty or fails validation.
 */
export async function placeOrder(
  cartToken: string,
  rawInput: unknown,
): Promise<CheckoutResult> {
  const parsed = CheckoutSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new CheckoutError(parsed.error.issues[0]?.message ?? "Invalid checkout details.");
  }
  const input = parsed.data;

  // Verify OTP before proceeding
  const otpResult = await verifyOTP(input.email, input.otp);
  if (!otpResult.verified) {
    if (otpResult.expired) {
      throw new CheckoutError("The verification code has expired. Please request a new one.");
    }
    if (otpResult.maxAttemptsExceeded) {
      throw new CheckoutError("Too many failed attempts. Please request a new code.");
    }
    throw new CheckoutError("Invalid verification code. Please try again.");
  }

  const problems = await validateCart(cartToken);
  if (problems.length > 0) {
    throw new CheckoutError(problems[0]!);
  }

  const summary = await getCart(cartToken);
  if (!summary || summary.lines.length === 0) {
    throw new CheckoutError("Your cart is empty.");
  }

  const total = summary.subtotal;

  // Look up the transfer account if provided
  let account: { id: string; name: string; active: boolean } | null = null;
  if (input.paymentMethodId) {
    account = await prisma.transferAccount.findUnique({
      where: { id: input.paymentMethodId },
      select: { id: true, name: true, active: true },
    });
    if (!account || !account.active) {
      throw new CheckoutError("Choose an active transfer account.");
    }
  }

  const placed = await prisma.$transaction(
    async (tx) => {
      await lockCheckoutCart(tx, summary.id);

      const replayId = await findCheckoutReplay(tx, summary.id);
      if (replayId) {
        const existing = await tx.order.findUnique({
          where: { id: replayId },
          include: { tracking: true, items: true },
        });
        if (existing?.tracking) {
          return {
            created: false as const,
            orderId: existing.id,
            reference: existing.reference,
            accessCode: existing.tracking.accessCode,
            totalAmount: moneyString(existing.totalAmount),
            currency: existing.currency,
            itemCount: existing.items.reduce((count, item) => count + item.quantity, 0),
          };
        }
      }

      const customer = await tx.customer.upsert({
        where: { email: input.email.toLowerCase() },
        update: { name: input.name, phone: input.phone ?? undefined },
        create: {
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone ?? null,
          status: "active",
        },
      });

      const reference = await generateReference(tx);
      const order = await tx.order.create({
        data: {
          reference,
          customerId: customer.id,
          status: INITIAL_STATUS,
          currency: summary.currency,
          totalAmount: total,
          notes: input.notes ?? null,
          items: {
            create: summary.lines.map((line) => ({
              productId: line.product.productId,
              name: line.product.title,
              unitPrice: moneyString(line.unitPrice),
              quantity: line.quantity,
            })),
          },
          storefrontItems: {
            create: summary.lines.map((line) => ({
              storefrontItemId: line.product.id,
              productId: line.product.id,
              title: line.product.title,
              quantity: line.quantity,
              unitPrice: moneyString(line.unitPrice),
              totalPrice: line.lineTotal,
              deliveryInstructions: line.product.deliveryInstructions,
            })),
          },
          // The order is created UNPAID. Payment is verified later, never
          // assumed at checkout. UNPAID is the status the payment state machine
          // expects, and it is what allows a transfer report to be recorded.
          payments: {
            create: {
              provider: account ? "bank_transfer" : "unknown",
              amount: total,
              currency: summary.currency,
              status: "UNPAID",
              transferAccountId: account?.id ?? null,
            },
          },
        },
      });

      const tracking = await tx.orderTracking.create({
        data: { orderId: order.id, accessCode: generateAccessCode() },
      });

      await writeAuditLog(
        {
          entityType: "Order",
          entityId: order.id,
          orderId: order.id,
          action: "storefront.order_placed",
          detail: {
            reference,
            totalAmount: total,
            currency: summary.currency,
            itemCount: summary.itemCount,
            paymentMethod: account?.name ?? null,
            customerEmail: customer.email,
          },
        },
        tx,
      );

      // The order is validated as soon as it is placed, so it moves straight to
      // awaiting payment and the customer can report their transfer.
      await transitionOrder(order.id, "ORDER_VALIDATED", { actorId: null, tx });
      await transitionOrder(order.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: null, tx });
      await ensureOrderIntakeTask(tx, { orderId: order.id, reference, cartId: summary.id });
      await recordNewOrderNotice(tx, {
        orderId: order.id,
        reference,
        customerName: input.name,
        packages: summary.lines.map((line) => line.product.title),
        amount: total,
        currency: summary.currency,
        createdAt: order.createdAt.toISOString(),
      });

      logger.info("Storefront order placed", {
        orderId: order.id,
        reference,
        totalAmount: total,
      });

      return {
        created: true as const,
        orderId: order.id,
        reference,
        accessCode: tracking.accessCode,
        totalAmount: total,
        currency: summary.currency,
        itemCount: summary.itemCount,
      };
    },
    { maxWait: 8000, timeout: 20000 },
  );

  if (placed.created) {
    // Invalidate OTP after successful order creation
    await invalidateOTP(input.email);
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
    itemCount: placed.itemCount,
  };
}
