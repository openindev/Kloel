import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  decryptGoogleConnectorToken,
  decryptMetaAdsToken,
  encryptGoogleConnectorToken,
  encryptMetaAdsToken,
  GOOGLE_ADS_CONNECTOR_PLATFORM,
  META_ADS_PLATFORM,
} from './ads-connector.crypto';
import type { AdsAccountSummary, AdsPlatform } from './ads-connector.types';

type ConnectorSettings = {
  meta?: { mode?: string; adAccountIds?: string[]; connectedAt?: string };
  google?: {
    mode?: string;
    customerIds?: string[];
    loginCustomerId?: string | null;
    connectedAt?: string;
  };
};

@Injectable()
export class AdsConnectorStore {
  constructor(private readonly prisma: PrismaService) {}

  async readSettings(workspaceId: string): Promise<ConnectorSettings> {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { providerSettings: true },
    });
    const settings = (workspace?.providerSettings || {}) as Record<string, unknown>;
    const adsConnector = settings.adsConnector;
    if (!adsConnector || typeof adsConnector !== 'object' || Array.isArray(adsConnector)) {
      return {};
    }
    const record = adsConnector as Record<string, unknown>;
    return {
      ...(record.meta && typeof record.meta === 'object' ? { meta: record.meta } : {}),
      ...(record.google && typeof record.google === 'object' ? { google: record.google } : {}),
    };
  }

  async writeSettings(workspaceId: string, next: ConnectorSettings): Promise<void> {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { providerSettings: true },
    });
    const current = ((workspace?.providerSettings || {}) as Record<string, unknown>) || {};
    await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        providerSettings: {
          ...current,
          adsConnector: next,
        },
      },
    });
  }

  async saveMetaCredential(
    workspaceId: string,
    accessToken: string,
    expiresIn?: number,
  ): Promise<void> {
    const expiresAt =
      typeof expiresIn === 'number' ? new Date(Date.now() + expiresIn * 1000) : null;
    await this.prisma.integrationCredential.upsert({
      where: { workspaceId_platform: { workspaceId, platform: META_ADS_PLATFORM } },
      create: {
        workspaceId,
        platform: META_ADS_PLATFORM,
        accessToken: encryptMetaAdsToken(accessToken),
        expiresAt,
        status: 'connected',
      },
      update: {
        accessToken: encryptMetaAdsToken(accessToken),
        expiresAt,
        status: 'connected',
        updatedAt: new Date(),
      },
    });
  }

  async saveGoogleCredential(
    workspaceId: string,
    tokens: { accessToken: string; refreshToken?: string | null; expiresIn?: number },
    loginCustomerId?: string | null,
  ): Promise<void> {
    const expiresAt =
      typeof tokens.expiresIn === 'number'
        ? new Date(Date.now() + tokens.expiresIn * 1000)
        : new Date(Date.now() + 60 * 60 * 1000);
    await this.prisma.integrationCredential.upsert({
      where: { workspaceId_platform: { workspaceId, platform: GOOGLE_ADS_CONNECTOR_PLATFORM } },
      create: {
        workspaceId,
        platform: GOOGLE_ADS_CONNECTOR_PLATFORM,
        accessToken: encryptGoogleConnectorToken(tokens.accessToken),
        refreshToken: tokens.refreshToken ? encryptGoogleConnectorToken(tokens.refreshToken) : null,
        expiresAt,
        loginCustomerId: loginCustomerId || null,
        status: 'connected',
      },
      update: {
        accessToken: encryptGoogleConnectorToken(tokens.accessToken),
        ...(tokens.refreshToken
          ? { refreshToken: encryptGoogleConnectorToken(tokens.refreshToken) }
          : {}),
        expiresAt,
        loginCustomerId: loginCustomerId || null,
        status: 'connected',
        updatedAt: new Date(),
      },
    });
  }

  async readMetaToken(workspaceId: string): Promise<string | null> {
    const cred = await this.prisma.integrationCredential.findUnique({
      where: { workspaceId_platform: { workspaceId, platform: META_ADS_PLATFORM } },
    });
    if (!cred || cred.status !== 'connected') {
      return null;
    }
    return decryptMetaAdsToken(cred.accessToken) || null;
  }

  async readGoogleCredential(workspaceId: string) {
    return this.prisma.integrationCredential.findUnique({
      where: { workspaceId_platform: { workspaceId, platform: GOOGLE_ADS_CONNECTOR_PLATFORM } },
    });
  }

  decryptGoogleAccessToken(token: string | null | undefined): string {
    return decryptGoogleConnectorToken(token);
  }

  decryptGoogleRefreshToken(token: string | null | undefined): string {
    return decryptGoogleConnectorToken(token);
  }

  async upsertAccounts(workspaceId: string, accounts: AdsAccountSummary[]): Promise<void> {
    for (const account of accounts) {
      if (!account.accountId) {
        continue;
      }
      await this.prisma.adAccount.upsert({
        where: {
          workspaceId_platform_accountId: {
            workspaceId,
            platform: account.platform,
            accountId: account.accountId,
          },
        },
        create: {
          workspaceId,
          platform: account.platform,
          accountId: account.accountId,
          accountName: account.accountName || null,
          status: 'connected',
        },
        update: {
          accountName: account.accountName || null,
          status: 'connected',
          lastSyncAt: new Date(),
        },
      });
    }
  }

  async listStoredAccounts(
    workspaceId: string,
    platform?: AdsPlatform,
  ): Promise<AdsAccountSummary[]> {
    const rows = await this.prisma.adAccount.findMany({
      where: {
        workspaceId,
        ...(platform ? { platform } : { platform: { in: ['meta', 'google'] } }),
      },
    });
    return rows.map((row) => ({
      platform: row.platform === 'google' ? 'google' : 'meta',
      accountId: row.accountId,
      accountName: row.accountName,
      status: row.status,
    }));
  }

  async disconnect(workspaceId: string, platform: AdsPlatform): Promise<void> {
    const credentialPlatform =
      platform === 'meta' ? META_ADS_PLATFORM : GOOGLE_ADS_CONNECTOR_PLATFORM;
    await this.prisma.integrationCredential.deleteMany({
      where: { workspaceId, platform: credentialPlatform },
    });
    await this.prisma.adAccount.deleteMany({
      where: { workspaceId, platform },
    });
    const settings = await this.readSettings(workspaceId);
    if (platform === 'meta') {
      delete settings.meta;
    } else {
      delete settings.google;
    }
    await this.writeSettings(workspaceId, settings);
  }
}
