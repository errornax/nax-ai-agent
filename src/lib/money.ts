/**
 * Decimal amounts for SAR and for stored percentages.
 *
 * Values stay in integer minor units. Addition, subtraction, multiplication
 * by a whole quantity, and division do not use JavaScript floating-point
 * arithmetic. A JavaScript number is accepted only at a boundary, such as a
 * form field, and is quantized immediately.
 *
 * SAR money uses 2 decimal places, matching Decimal(14, 2). Stored
 * percentages use 4 decimal places, matching Decimal(7, 4). Purchase margins
 * keep the previous 2-decimal rounding and are written into that 4-place
 * column. Rounding of an exact half is away from zero, which matches
 * `Number(value.toFixed(scale))` for the positive amounts this company
 * records.
 *
 * `moneyForDisplay` is for Intl and chart scales only. Its result is not
 * stored and is not used for a later calculation.
 */

const MONEY_SCALE = 2;
const PERCENT_SCALE = 4;

export type MoneyLike = number | string | { toFixed(digits?: number): string } | null | undefined;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

function isFixedSource(value: object): value is { toFixed(digits?: number): string } {
  return typeof (value as { toFixed?: unknown }).toFixed === "function";
}

function parseFixedString(text: string, scale: number): bigint {
  const match = text.trim().match(/^([+-])?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    throw new MoneyError(`Invalid decimal "${text}".`);
  }

  const negative = match[1] === "-";
  const whole = BigInt(match[2] ?? "0");
  const fraction = match[3] ?? "";
  const padded = fraction.padEnd(scale + 1, "0");
  const kept = padded.slice(0, scale);
  const next = padded.slice(scale, scale + 1);
  let minor = whole * 10n ** BigInt(scale) + BigInt(kept === "" ? "0" : kept);
  if (next >= "5") minor += 1n;
  return negative ? -minor : minor;
}

function parseAmount(value: MoneyLike, scale: number): bigint | null {
  if (value == null) return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return parseFixedString(value.toFixed(scale), scale);
  }
  if (typeof value === "string") {
    if (value.trim() === "") return null;
    return parseFixedString(value, scale);
  }
  if (typeof value === "object" && isFixedSource(value)) {
    return parseFixedString(value.toFixed(scale), scale);
  }
  throw new MoneyError("Unsupported decimal value.");
}

function requireAmount(value: MoneyLike, scale: number): bigint {
  const parsed = parseAmount(value, scale);
  if (parsed == null) {
    throw new MoneyError("A decimal amount is required.");
  }
  return parsed;
}

function formatMinor(minor: bigint, scale: number): string {
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const factor = 10n ** BigInt(scale);
  const whole = absolute / factor;
  const fraction = (absolute % factor).toString().padStart(scale, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

function divideRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new MoneyError("Cannot divide by zero.");
  }
  const negative = numerator < 0n !== denominator < 0n;
  const left = numerator < 0n ? -numerator : numerator;
  const right = denominator < 0n ? -denominator : denominator;
  let quotient = left / right;
  const remainder = left % right;
  if (remainder * 2n >= right) quotient += 1n;
  return negative ? -quotient : quotient;
}

function wholeQuantity(quantity: number): bigint {
  if (!Number.isInteger(quantity)) {
    throw new MoneyError("A quantity must be a whole number.");
  }
  return BigInt(quantity);
}

/** Quantize a SAR amount to 2 decimal places. */
export function moneyString(value: MoneyLike): string {
  return formatMinor(requireAmount(value ?? 0, MONEY_SCALE), MONEY_SCALE);
}

/** Quantize a percentage to 4 decimal places. */
export function percentString(value: MoneyLike): string {
  return formatMinor(requireAmount(value ?? 0, PERCENT_SCALE), PERCENT_SCALE);
}

export function addMoney(left: MoneyLike, right: MoneyLike): string {
  return formatMinor(
    requireAmount(left ?? 0, MONEY_SCALE) + requireAmount(right ?? 0, MONEY_SCALE),
    MONEY_SCALE,
  );
}

export function subMoney(left: MoneyLike, right: MoneyLike): string {
  return formatMinor(
    requireAmount(left ?? 0, MONEY_SCALE) - requireAmount(right ?? 0, MONEY_SCALE),
    MONEY_SCALE,
  );
}

export function sumMoney(values: readonly MoneyLike[]): string {
  const total = values.reduce<bigint>(
    (sum, value) => sum + requireAmount(value ?? 0, MONEY_SCALE),
    0n,
  );
  return formatMinor(total, MONEY_SCALE);
}

/** Multiply a unit amount by a whole quantity and quantize to 2 decimal places. */
export function mulMoney(unit: MoneyLike, quantity: number): string {
  return formatMinor(requireAmount(unit ?? 0, MONEY_SCALE) * wholeQuantity(quantity), MONEY_SCALE);
}

/** Divide an amount by a whole quantity and quantize to 2 decimal places. */
export function divMoney(amount: MoneyLike, quantity: number): string {
  const divisor = wholeQuantity(quantity);
  if (divisor === 0n) return moneyString(amount);
  return formatMinor(divideRound(requireAmount(amount ?? 0, MONEY_SCALE), divisor), MONEY_SCALE);
}

export function compareMoney(left: MoneyLike, right: MoneyLike): -1 | 0 | 1 {
  const delta = requireAmount(left ?? 0, MONEY_SCALE) - requireAmount(right ?? 0, MONEY_SCALE);
  if (delta < 0n) return -1;
  if (delta > 0n) return 1;
  return 0;
}

export function moneyIsZero(value: MoneyLike): boolean {
  return requireAmount(value ?? 0, MONEY_SCALE) === 0n;
}

export function moneyIsNegative(value: MoneyLike): boolean {
  return requireAmount(value ?? 0, MONEY_SCALE) < 0n;
}

/** Sign check at percentage scale, so a fraction of a percent stays negative. */
export function isNegativeDecimal(value: MoneyLike): boolean {
  return requireAmount(value ?? 0, PERCENT_SCALE) < 0n;
}

/** True when the value is greater than zero at percentage scale. */
export function isPositiveDecimal(value: MoneyLike): boolean {
  return requireAmount(value ?? 0, PERCENT_SCALE) > 0n;
}

/**
 * Margin as a percentage of revenue, rounded to 2 decimal places.
 *
 * That is the rounding `calculatePurchaseSummary` used before the column
 * became Decimal(7, 4). The extra two places in the column stay zero.
 */
export function marginPercent(profit: MoneyLike, revenue: MoneyLike): string {
  const revenueMinor = requireAmount(revenue ?? 0, MONEY_SCALE);
  if (revenueMinor === 0n) return formatMinor(0n, PERCENT_SCALE);
  const profitMinor = requireAmount(profit ?? 0, MONEY_SCALE);
  const scaled = divideRound(profitMinor * 100n * 100n, revenueMinor);
  return formatMinor(scaled * 100n, PERCENT_SCALE);
}

/**
 * Percentage movement from one price to the next, at 4 decimal places.
 * A zero starting price has no percentage movement.
 */
export function changePercent(previous: MoneyLike, current: MoneyLike): string {
  const previousMinor = requireAmount(previous ?? 0, MONEY_SCALE);
  if (previousMinor === 0n) return formatMinor(0n, PERCENT_SCALE);
  const delta = requireAmount(current ?? 0, MONEY_SCALE) - previousMinor;
  const scaled = divideRound(delta * 100n * 10n ** BigInt(PERCENT_SCALE), previousMinor);
  return formatMinor(scaled, PERCENT_SCALE);
}

/**
 * Whether the absolute price movement is greater than 0.1 percent.
 *
 * The comparison uses the unrounded ratio, so quantizing the stored
 * percentage cannot move a price across the review threshold.
 */
export function priceMovedMaterially(previous: MoneyLike, current: MoneyLike): boolean {
  const previousMinor = requireAmount(previous ?? 0, MONEY_SCALE);
  if (previousMinor === 0n) return false;
  const delta = requireAmount(current ?? 0, MONEY_SCALE) - previousMinor;
  const absoluteDelta = delta < 0n ? -delta : delta;
  const absolutePrevious = previousMinor < 0n ? -previousMinor : previousMinor;
  return absoluteDelta * 1000n > absolutePrevious;
}

/**
 * True when the absolute difference is greater than the given tolerance.
 * The tolerance is a SAR amount such as "0.01" or "0.001". Inputs are
 * compared at 4 decimal places so a fraction of a halala still counts.
 */
export function moneyDiffersByMoreThan(
  left: MoneyLike,
  right: MoneyLike,
  tolerance: MoneyLike,
): boolean {
  const delta = requireAmount(left ?? 0, PERCENT_SCALE) - requireAmount(right ?? 0, PERCENT_SCALE);
  const absolute = delta < 0n ? -delta : delta;
  return absolute > requireAmount(tolerance, PERCENT_SCALE);
}

/** Signed difference at 2 decimal places. */
export function moneyDifference(left: MoneyLike, right: MoneyLike): string {
  return formatMinor(
    requireAmount(left ?? 0, MONEY_SCALE) - requireAmount(right ?? 0, MONEY_SCALE),
    MONEY_SCALE,
  );
}

/**
 * A number for Intl or a chart axis. The amount is quantized first.
 * Do not write this number back to the database.
 */
export function moneyForDisplay(value: MoneyLike): number {
  const parsed = parseAmount(value, MONEY_SCALE);
  if (parsed == null) return Number.NaN;
  const text = formatMinor(parsed, MONEY_SCALE);
  const negative = text.startsWith("-");
  const [whole, fraction] = text.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number(fraction);
  return (negative ? -cents : cents) / 100;
}

/** A number for percentage display. Do not write this number back. */
export function percentForDisplay(value: MoneyLike): number {
  const parsed = parseAmount(value, PERCENT_SCALE);
  if (parsed == null) return Number.NaN;
  const text = formatMinor(parsed, PERCENT_SCALE);
  const negative = text.startsWith("-");
  const [whole, fraction] = text.replace("-", "").split(".");
  const units = Number(whole) * 10_000 + Number(fraction);
  return (negative ? -units : units) / 10_000;
}
