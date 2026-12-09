/**
 * The employee role that receives a new customer order.
 *
 * This is the same role the orchestrator uses for `review_order`. The lookup
 * is by this stored role, never by a person's name.
 */
export const REVIEW_ORDER_ROLE = "customer_operations";

export const ORDER_INTAKE_TASK_KIND = "review_order";

/** Marker stored on the intake task so a repeated checkout finds the same order. */
export function checkoutCartMarker(cartId: string): string {
  return `checkout-cart:${cartId}`;
}
