export const ADS_CONNECTOR_DEFAULT_MAX_DAILY_BUDGET_CENTS = 10_000;

export type AdsMutationIntent = {
  dryRun?: boolean;
  confirm?: boolean;
};

export type AdsGuardrailDecision =
  | { ok: true; dryRun: boolean }
  | { ok: false; error: string; requiresConfirmation?: boolean };

export function readMaxDailyBudgetCents(
  raw: string | undefined = process.env.ADS_CONNECTOR_MAX_DAILY_BUDGET_CENTS,
): number {
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.floor(parsed);
  }
  return ADS_CONNECTOR_DEFAULT_MAX_DAILY_BUDGET_CENTS;
}

export function evaluateBudgetCap(
  dailyBudgetCents: number,
  maxDailyBudgetCents: number = readMaxDailyBudgetCents(),
): AdsGuardrailDecision {
  if (!Number.isFinite(dailyBudgetCents) || dailyBudgetCents <= 0) {
    return { ok: false, error: 'daily_budget_cents_required' };
  }
  if (dailyBudgetCents > maxDailyBudgetCents) {
    return {
      ok: false,
      error: `daily_budget_exceeds_cap:${maxDailyBudgetCents}`,
    };
  }
  return {
    ok: true,
    dryRun: false,
  };
}

export function evaluateMutationGuardrails(
  intent: AdsMutationIntent,
  options: { destructive?: boolean } = {},
): AdsGuardrailDecision {
  if (intent.dryRun === true) {
    return {
      ok: true,
      dryRun: true,
    };
  }
  if (options.destructive !== false && intent.confirm !== true) {
    return {
      ok: false,
      error: 'confirmation_required',
      requiresConfirmation: true,
    };
  }
  return {
    ok: true,
    dryRun: false,
  };
}

export function forcePausedStatus(): 'PAUSED' {
  return 'PAUSED';
}

export function asBoolean(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function defaultDateRange(
  since?: unknown,
  until?: unknown,
): { since: string; until: string } {
  const untilValue = asString(until) || new Date().toISOString().slice(0, 10);
  if (asString(since)) {
    return { since: asString(since), until: untilValue };
  }
  const start = new Date(`${untilValue}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - 7);
  return { since: start.toISOString().slice(0, 10), until: untilValue };
}
