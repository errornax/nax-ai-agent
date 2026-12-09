/**
 * Approval gates.
 *
 * Absolute rule 15: all financial actions must have explicit authorization.
 * Absolute rule 9: products are never delivered before administrator approval.
 *
 * Each gate is represented by an `Approval` row. A gate is satisfied only when
 * a row exists with status `approved` and a recorded actor.
 */

import {
  GATE_REQUIRED_FROM,
  GATE_TARGET_STATUS,
  type AdminGate,
  type OrderStatus,
} from "./order-state-machine";

export const APPROVAL_STAGES = ["payment_approval", "purchase_approval", "delivery_authorization"] as const;

export type ApprovalStage = (typeof APPROVAL_STAGES)[number];

export const APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export class ApprovalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalError";
  }
}

export const STAGE_TARGET_STATUS = GATE_TARGET_STATUS;
export const STAGE_REQUIRED_FROM = GATE_REQUIRED_FROM;

export function isApprovalStage(value: unknown): value is ApprovalStage {
  return typeof value === "string" && (APPROVAL_STAGES as readonly string[]).includes(value);
}

/**
 * A gate is only satisfied by an explicit, attributed approval.
 * `actorId` is required so every approval is attributable to a real
 * administrator record — there are no anonymous or implicit approvals.
 */
export function assertApprovalDecidable(stage: ApprovalStage, actorId: string | null | undefined): void {
  if (!isApprovalStage(stage)) {
    throw new ApprovalError(`Unknown approval stage "${stage}".`);
  }
  if (!actorId || actorId.trim().length === 0) {
    throw new ApprovalError(
      `The "${stage}" gate requires an explicit authorising administrator. No approval was recorded.`,
    );
  }
}

/**
 * Decide an approval. Grants and rejections are both final and audited.
 */
export function decideApproval(
  stage: ApprovalStage,
  status: Exclude<ApprovalStatus, "pending">,
  actorId: string | null | undefined,
  note?: string,
): { stage: ApprovalStage; status: ApprovalStatus; actorId: string; note: string | null } {
  assertApprovalDecidable(stage, actorId);
  return {
    stage,
    status,
    actorId: actorId as string,
    note: note && note.trim().length > 0 ? note.trim() : null,
  };
}

/** Whether the given stage has a satisfying approval recorded. */
export function hasApproval(
  approvals: readonly { stage: string; status: string; actorId: string | null }[],
  stage: ApprovalStage,
): boolean {
  return approvals.some((a) => a.stage === stage && a.status === "approved" && Boolean(a.actorId));
}

/**
 * Order statuses in which a granted delivery authorisation may still release
 * a product. Leaving these states invalidates the authorisation for release
 * even if the approval row is still on record.
 */
export const DELIVERY_RELEASE_STATUSES = ["DELIVERY_AUTHORIZED", "DELIVERY_IN_PROGRESS"] as const;

export type DeliveryReleaseStatus = (typeof DELIVERY_RELEASE_STATUSES)[number];

/** An attributed, approved delivery-authorisation gate. */
export function hasDeliveryAuthorization(
  approvals: readonly { stage: string; status: string; actorId: string | null }[],
): boolean {
  return hasApproval(approvals, "delivery_authorization");
}

/**
 * A delivery may be prepared or released only while the human authorisation
 * is still approved and the order is still in a release state.
 *
 * A rejected, pending, or anonymous approval does not count. An order that
 * has left the authorised states does not count either.
 */
export function isDeliveryAuthorizationValid(
  approvals: readonly { stage: string; status: string; actorId: string | null }[],
  orderStatus: string,
): boolean {
  return (
    hasDeliveryAuthorization(approvals) &&
    (DELIVERY_RELEASE_STATUSES as readonly string[]).includes(orderStatus)
  );
}

/** The status a stage unlocks, typed for the state machine. */
export function targetStatusFor(stage: ApprovalStage): OrderStatus {
  return GATE_TARGET_STATUS[stage];
}

/** The status a stage must be reached from. */
export function requiredFromFor(stage: ApprovalStage): OrderStatus {
  return GATE_REQUIRED_FROM[stage];
}
