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
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { getCart, validateCart } from "./cart";
import { INITIAL_STATUS } from "@/lib/workflow/order-state-machine";
import { transitionOrder } from "@/lib/services/order-service";

export const CheckoutSchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  phone: z.string().trim().max(40).optional(),
  paymentMethod: z.enum(["al_rajhi", "urpay"]),
  notes: z.string().trim().max(1000).optional(),
});

export type CheckoutInput = z.infer<typeof CheckoutSchema>;

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  al_rajhi: "Al Rajhi Bank transfer",
  urpay: "urpay transfer",
};

export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutError";
  }
}

/** Generate a unique, human-readable order reference. */
async function generateReference(): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.order.count();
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
  totalAmount: number;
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

  const problems = await validateCart(cartToken);
  if (problems.length > 0) {
    throw new CheckoutError(problems[0]!);
  }

  const summary = await getCart(cartToken);
  if (!summary || summary.lines.length === 0) {
    throw new CheckoutError("Your cart is empty.");
  }

  const customer = await prisma.customer.upsert({
    where: { email: input.email.toLowerCase() },
    update: { name: input.name, phone: input.phone ?? undefined },
    create: {
      name: input.name,
      email: input.email.toLowerCase(),
      phone: input.phone ?? null,
      status: "active",
    },
  });

  const reference = await generateReference();
  const total = summary.subtotal;

  const order = await prisma.order.create({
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
          unitPrice: line.unitPrice,
          quantity: line.quantity,
        })),
      },
      storefrontItems: {
        create: summary.lines.map((line) => ({
          storefrontItemId: line.product.id,
          productId: line.product.id,
          title: line.product.title,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalPrice: line.lineTotal,
          deliveryInstructions: line.product.deliveryInstructions,
        })),
      },
      // The order is created UNPAID. Payment is verified later, never
      // assumed at checkout. UNPAID is the status the payment state machine
      // expects, and it is what allows a transfer report to be recorded.
      payments: {
        create: {
          provider: input.paymentMethod,
          amount: total,
          currency: summary.currency,
          status: "UNPAID",
        },
      },
    },
  });

  const tracking = await prisma.orderTracking.create({
    data: { orderId: order.id, accessCode: generateAccessCode() },
  });

  await writeAuditLog({
    entityType: "Order",
    entityId: order.id,
    orderId: order.id,
    action: "storefront.order_placed",
    detail: {
      reference,
      totalAmount: total,
      currency: summary.currency,
      itemCount: summary.itemCount,
      paymentMethod: input.paymentMethod,
      customerEmail: customer.email,
    },
  });

  // The order is validated as soon as it is placed, so it moves straight to
  // awaiting payment and the customer can report their transfer.
  await transitionOrder(order.id, "ORDER_VALIDATED", { actorId: null });
  await transitionOrder(order.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: null });

  logger.info("Storefront order placed", {
    orderId: order.id,
    reference,
    totalAmount: total,
  });

  return {
    orderId: order.id,
    reference,
    accessCode: tracking.accessCode,
    totalAmount: total,
    currency: summary.currency,
    itemCount: summary.itemCount,
  };
}
