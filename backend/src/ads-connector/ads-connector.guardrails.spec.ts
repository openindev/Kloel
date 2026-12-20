import {
  evaluateBudgetCap,
  evaluateMutationGuardrails,
  forcePausedStatus,
  readMaxDailyBudgetCents,
} from './ads-connector.guardrails';

describe('ads connector guardrails', () => {
  it('defaults the daily budget cap to 10000 cents', () => {
    expect(readMaxDailyBudgetCents('')).toBe(10_000);
  });

  it('rejects budgets above the safety cap', () => {
    expect(evaluateBudgetCap(20_000, 10_000)).toEqual({
      ok: false,
      error: 'daily_budget_exceeds_cap:10000',
    });
  });

  it('requires confirmation unless dry-run is set', () => {
    expect(evaluateMutationGuardrails({})).toEqual({
      ok: false,
      error: 'confirmation_required',
      requiresConfirmation: true,
    });
    expect(evaluateMutationGuardrails({ dryRun: true })).toEqual({ ok: true, dryRun: true });
    expect(evaluateMutationGuardrails({ confirm: true })).toEqual({ ok: true, dryRun: false });
  });

  it('always creates campaigns as PAUSED', () => {
    expect(forcePausedStatus()).toBe('PAUSED');
  });
});
