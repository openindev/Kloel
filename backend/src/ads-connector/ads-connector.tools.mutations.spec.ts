import { AdsConnectorMutationsService } from './ads-connector.tools.mutations';

describe('AdsConnectorMutationsService', () => {
  const access = { isWorkspaceEnabled: jest.fn().mockResolvedValue(true) };
  const connector = { resolveGoogleSession: jest.fn() };
  const store = {
    readMetaToken: jest.fn().mockResolvedValue('meta-token'),
    listStoredAccounts: jest.fn().mockResolvedValue([{ accountId: '123' }]),
  };
  const meta = {
    updateStatus: jest.fn(),
    updateDailyBudget: jest.fn(),
    createCampaignPaused: jest.fn().mockResolvedValue({ id: 'camp-1' }),
  };
  const google = { mutate: jest.fn() };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };

  const service = new AdsConnectorMutationsService(
    access as never,
    connector as never,
    store as never,
    meta as never,
    google as never,
    audit as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    access.isWorkspaceEnabled.mockResolvedValue(true);
  });

  it('blocks mutations for workspaces outside the MVP allowlist', async () => {
    access.isWorkspaceEnabled.mockResolvedValue(false);
    await expect(
      service.createCampaign('ws-x', { platform: 'meta', name: 'Teste', confirm: true }),
    ).resolves.toEqual({ success: false, error: 'ads_connector_mvp_not_enabled' });
    expect(meta.createCampaignPaused).not.toHaveBeenCalled();
  });

  it('requires confirmation before creating a campaign', async () => {
    const result = await service.createCampaign('ws-1', { platform: 'meta', name: 'Lancamento' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('confirmation_required');
      expect(result.preview).toEqual(
        expect.objectContaining({ name: 'Lancamento', status: 'PAUSED' }),
      );
    }
    expect(meta.createCampaignPaused).not.toHaveBeenCalled();
  });

  it('creates Meta campaigns as PAUSED after confirmation', async () => {
    const result = await service.createCampaign('ws-1', {
      platform: 'meta',
      name: 'Lancamento',
      dailyBudgetCents: 1500,
      confirm: true,
    });
    expect(result.success).toBe(true);
    expect(meta.createCampaignPaused).toHaveBeenCalledWith(
      'meta-token',
      '123',
      'Lancamento',
      1500,
      'OUTCOME_TRAFFIC',
    );
  });

  it('does not call the provider during dry-run pause', async () => {
    const result = await service.setEntityStatus(
      'ws-1',
      { platform: 'meta', entityType: 'campaign', entityId: 'c1', dryRun: true },
      'PAUSED',
    );
    expect(result).toEqual(
      expect.objectContaining({
        success: true,
        dryRun: true,
      }),
    );
    expect(meta.updateStatus).not.toHaveBeenCalled();
  });

  it('rejects daily budgets above the safety cap', async () => {
    const result = await service.updateDailyBudget('ws-1', {
      platform: 'meta',
      entityType: 'campaign',
      entityId: 'c1',
      dailyBudgetCents: 99_000,
      confirm: true,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('daily_budget_exceeds_cap');
    }
    expect(meta.updateDailyBudget).not.toHaveBeenCalled();
  });
});
