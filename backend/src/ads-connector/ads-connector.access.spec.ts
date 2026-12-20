import { AdsConnectorAccessService, parseAdsConnectorAllowlist } from './ads-connector.access';

describe('ads connector allowlist', () => {
  const original = process.env.ADS_CONNECTOR_MVP_EMAILS;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.ADS_CONNECTOR_MVP_EMAILS;
    } else {
      process.env.ADS_CONNECTOR_MVP_EMAILS = original;
    }
  });

  it('defaults to the tester email when the env var is empty', () => {
    delete process.env.ADS_CONNECTOR_MVP_EMAILS;
    expect(parseAdsConnectorAllowlist()).toEqual(['parise.angelo@gmail.com']);
  });

  it('parses a comma-separated allowlist', () => {
    expect(parseAdsConnectorAllowlist(' A@Example.com, b@example.com ')).toEqual([
      'a@example.com',
      'b@example.com',
    ]);
  });

  it('enables a workspace when any agent email is allowlisted', async () => {
    process.env.ADS_CONNECTOR_MVP_EMAILS = 'parise.angelo@gmail.com';
    const prisma = {
      agent: {
        findMany: jest.fn().mockResolvedValue([{ email: 'parise.angelo@gmail.com' }]),
      },
    };
    const service = new AdsConnectorAccessService(prisma as never);
    await expect(service.isWorkspaceEnabled('ws-1')).resolves.toBe(true);
    expect(prisma.agent.findMany).toHaveBeenCalledWith({
      where: { workspaceId: 'ws-1', deletedAt: null },
      select: { email: true },
    });
  });

  it('rejects workspaces without an allowlisted agent', async () => {
    process.env.ADS_CONNECTOR_MVP_EMAILS = 'parise.angelo@gmail.com';
    const prisma = {
      agent: {
        findMany: jest.fn().mockResolvedValue([{ email: 'other@example.com' }]),
      },
    };
    const service = new AdsConnectorAccessService(prisma as never);
    await expect(service.isWorkspaceEnabled('ws-2', 'other@example.com')).resolves.toBe(false);
  });
});
