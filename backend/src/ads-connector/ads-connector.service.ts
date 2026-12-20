import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AdsConnectorAccessService } from './ads-connector.access';
import { GoogleAdsConnectorClient } from './google-ads.client';
import { MetaAdsConnectorClient } from './meta-ads.client';
import {
  buildGoogleAdsAuthUrl,
  buildMetaAdsAuthUrl,
  resolveGoogleAdsRedirectUri,
  resolveMetaAdsRedirectUri,
  verifyAdsOAuthState,
} from './ads-connector.oauth';
import { AdsConnectorStore } from './ads-connector.store';
import { readMaxDailyBudgetCents } from './ads-connector.guardrails';
import type { AdsConnectorPlatformStatus, AdsPlatform } from './ads-connector.types';

@Injectable()
export class AdsConnectorService {
  constructor(
    private readonly access: AdsConnectorAccessService,
    private readonly store: AdsConnectorStore,
    private readonly meta: MetaAdsConnectorClient,
    private readonly google: GoogleAdsConnectorClient,
    private readonly audit: AuditService,
  ) {}

  async getAccess(workspaceId: string, email?: string | null) {
    const enabled = await this.access.isWorkspaceEnabled(workspaceId, email);
    return {
      enabled,
      allowlistHint: enabled ? this.access.allowlist().filter((entry) => entry !== '*') : [],
      maxDailyBudgetCents: readMaxDailyBudgetCents(),
    };
  }

  async getStatus(workspaceId: string, email?: string | null) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    const [meta, google] = await Promise.all([
      this.platformStatus(workspaceId, 'meta'),
      this.platformStatus(workspaceId, 'google'),
    ]);
    return {
      enabled: true,
      maxDailyBudgetCents: readMaxDailyBudgetCents(),
      platforms: { meta, google },
    };
  }

  async getMetaAuthUrl(workspaceId: string, email?: string | null) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    return buildMetaAdsAuthUrl(workspaceId);
  }

  async getGoogleAuthUrl(workspaceId: string, email?: string | null) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    return buildGoogleAdsAuthUrl(workspaceId);
  }

  async completeMetaOAuth(
    workspaceId: string,
    body: { code?: string; state?: string; redirectUri?: string },
    email?: string | null,
  ) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    const code = String(body.code || '').trim();
    const state = verifyAdsOAuthState(body.state);
    if (!code) {
      throw new BadRequestException('missing_code');
    }
    if (!state || state.workspaceId !== workspaceId || state.platform !== 'meta') {
      throw new BadRequestException('invalid_state');
    }
    const tokens = await this.meta.exchangeCode(
      code,
      body.redirectUri || resolveMetaAdsRedirectUri(),
    );
    await this.store.saveMetaCredential(workspaceId, tokens.accessToken, tokens.expiresIn);
    const accounts = await this.meta.listAdAccounts(tokens.accessToken);
    await this.store.upsertAccounts(workspaceId, accounts);
    const settings = await this.store.readSettings(workspaceId);
    await this.store.writeSettings(workspaceId, {
      ...settings,
      meta: {
        mode: 'oauth',
        adAccountIds: accounts.map((account) => account.accountId),
        connectedAt: new Date().toISOString(),
      },
    });
    await this.audit.log({
      workspaceId,
      action: 'ADS_CONNECTOR_META_OAUTH',
      resource: 'AdsConnector',
      details: { accountCount: accounts.length },
    });
    return { connected: true, accounts };
  }

  async completeGoogleOAuth(
    workspaceId: string,
    body: { code?: string; state?: string; redirectUri?: string },
    email?: string | null,
  ) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    const code = String(body.code || '').trim();
    const state = verifyAdsOAuthState(body.state);
    if (!code) {
      throw new BadRequestException('missing_code');
    }
    if (!state || state.workspaceId !== workspaceId || state.platform !== 'google') {
      throw new BadRequestException('invalid_state');
    }
    const tokens = await this.exchangeGoogleCode(
      code,
      body.redirectUri || resolveGoogleAdsRedirectUri(),
    );
    await this.store.saveGoogleCredential(workspaceId, tokens);
    const accounts = await this.google.listAccessibleCustomers(tokens.accessToken);
    await this.store.upsertAccounts(workspaceId, accounts);
    const settings = await this.store.readSettings(workspaceId);
    await this.store.writeSettings(workspaceId, {
      ...settings,
      google: {
        mode: 'oauth',
        customerIds: accounts.map((account) => account.accountId),
        connectedAt: new Date().toISOString(),
      },
    });
    await this.audit.log({
      workspaceId,
      action: 'ADS_CONNECTOR_GOOGLE_OAUTH',
      resource: 'AdsConnector',
      details: { accountCount: accounts.length },
    });
    return { connected: true, accounts };
  }

  async connectMetaTestToken(
    workspaceId: string,
    body: { accessToken?: string; adAccountId?: string },
    email?: string | null,
  ) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    const accessToken = String(body.accessToken || '').trim();
    const adAccountId = String(body.adAccountId || '')
      .replace(/^act_/, '')
      .trim();
    if (!accessToken || !adAccountId) {
      throw new BadRequestException('meta_test_token_and_ad_account_required');
    }
    const account = await this.meta.pingAccount(accessToken, adAccountId);
    await this.store.saveMetaCredential(workspaceId, accessToken);
    await this.store.upsertAccounts(workspaceId, [account]);
    const settings = await this.store.readSettings(workspaceId);
    await this.store.writeSettings(workspaceId, {
      ...settings,
      meta: {
        mode: 'test_token',
        adAccountIds: [account.accountId],
        connectedAt: new Date().toISOString(),
      },
    });
    await this.audit.log({
      workspaceId,
      action: 'ADS_CONNECTOR_META_TEST_TOKEN',
      resource: 'AdsConnector',
      resourceId: account.accountId,
    });
    return { connected: true, account };
  }

  async connectGoogleTestAccount(
    workspaceId: string,
    body: {
      refreshToken?: string;
      accessToken?: string;
      customerId?: string;
      loginCustomerId?: string;
    },
    email?: string | null,
  ) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    const refreshToken = String(body.refreshToken || '').trim();
    let accessToken = String(body.accessToken || '').trim();
    const customerId = String(body.customerId || '').replace(/\D/g, '');
    const loginCustomerId = String(body.loginCustomerId || '').replace(/\D/g, '') || null;
    if (!customerId || (!refreshToken && !accessToken)) {
      throw new BadRequestException('google_test_customer_and_token_required');
    }
    if (refreshToken) {
      const refreshed = await this.google.refreshAccessToken(refreshToken);
      accessToken = refreshed.accessToken;
      await this.store.saveGoogleCredential(
        workspaceId,
        { accessToken, refreshToken, expiresIn: refreshed.expiresIn },
        loginCustomerId,
      );
    } else {
      await this.store.saveGoogleCredential(workspaceId, { accessToken }, loginCustomerId);
    }
    const accounts = await this.google.listAccessibleCustomers(accessToken, loginCustomerId);
    const selected =
      accounts.find((account) => account.accountId === customerId) ||
      ({
        platform: 'google' as const,
        accountId: customerId,
        accountName: customerId,
        status: 'connected',
      } satisfies (typeof accounts)[number]);
    await this.google.listCampaigns(accessToken, customerId, loginCustomerId);
    await this.store.upsertAccounts(workspaceId, accounts.length > 0 ? accounts : [selected]);
    const settings = await this.store.readSettings(workspaceId);
    await this.store.writeSettings(workspaceId, {
      ...settings,
      google: {
        mode: 'test_account',
        customerIds: (accounts.length > 0 ? accounts : [selected]).map(
          (account) => account.accountId,
        ),
        loginCustomerId,
        connectedAt: new Date().toISOString(),
      },
    });
    await this.audit.log({
      workspaceId,
      action: 'ADS_CONNECTOR_GOOGLE_TEST_ACCOUNT',
      resource: 'AdsConnector',
      resourceId: customerId,
    });
    return { connected: true, accounts: accounts.length > 0 ? accounts : [selected] };
  }

  async testConnection(workspaceId: string, platform: AdsPlatform, email?: string | null) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    if (platform === 'meta') {
      const token = await this.store.readMetaToken(workspaceId);
      if (!token) {
        throw new BadRequestException('meta_ads_not_connected');
      }
      const accounts = await this.meta.listAdAccounts(token);
      await this.store.upsertAccounts(workspaceId, accounts);
      return {
        ok: true,
        platform,
        accounts,
      };
    }
    const session = await this.resolveGoogleSession(workspaceId);
    const accounts = await this.google.listAccessibleCustomers(
      session.accessToken,
      session.loginCustomerId,
    );
    await this.store.upsertAccounts(workspaceId, accounts);
    return {
      ok: true,
      platform,
      accounts,
    };
  }

  async disconnect(workspaceId: string, platform: AdsPlatform, email?: string | null) {
    await this.access.assertWorkspaceEnabled(workspaceId, email);
    await this.store.disconnect(workspaceId, platform);
    await this.audit.log({
      workspaceId,
      action:
        platform === 'meta' ? 'ADS_CONNECTOR_META_DISCONNECT' : 'ADS_CONNECTOR_GOOGLE_DISCONNECT',
      resource: 'AdsConnector',
    });
    return { disconnected: true, platform };
  }

  async resolveGoogleSession(workspaceId: string) {
    const cred = await this.store.readGoogleCredential(workspaceId);
    if (!cred || cred.status !== 'connected') {
      throw new BadRequestException('google_ads_not_connected');
    }
    let accessToken = this.store.decryptGoogleAccessToken(cred.accessToken);
    const refreshToken = this.store.decryptGoogleRefreshToken(cred.refreshToken);
    const expired = cred.expiresAt ? cred.expiresAt.getTime() < Date.now() + 30_000 : false;
    if (refreshToken && (expired || !accessToken)) {
      const refreshed = await this.google.refreshAccessToken(refreshToken);
      accessToken = refreshed.accessToken;
      await this.store.saveGoogleCredential(
        workspaceId,
        { accessToken, refreshToken, expiresIn: refreshed.expiresIn },
        cred.loginCustomerId,
      );
    }
    if (!accessToken) {
      throw new BadRequestException('google_ads_not_connected');
    }
    const settings = await this.store.readSettings(workspaceId);
    return {
      accessToken,
      loginCustomerId: cred.loginCustomerId || settings.google?.loginCustomerId || null,
      customerIds: settings.google?.customerIds || [],
    };
  }

  private async platformStatus(
    workspaceId: string,
    platform: AdsPlatform,
  ): Promise<AdsConnectorPlatformStatus> {
    const settings = await this.store.readSettings(workspaceId);
    const accounts = await this.store.listStoredAccounts(workspaceId, platform);
    if (platform === 'meta') {
      const token = await this.store.readMetaToken(workspaceId);
      return {
        platform,
        connected: Boolean(token),
        status: token ? 'connected' : 'disconnected',
        mode: settings.meta?.mode || null,
        accounts,
        clientConfigured: this.meta.isConfigured(),
        testModeAvailable: true,
      };
    }
    const cred = await this.store.readGoogleCredential(workspaceId);
    return {
      platform,
      connected: Boolean(cred && cred.status === 'connected'),
      status: cred?.status || 'disconnected',
      mode: settings.google?.mode || null,
      accounts,
      clientConfigured: this.google.oauthConfigured() && this.google.developerTokenConfigured(),
      testModeAvailable: this.google.developerTokenConfigured(),
    };
  }

  private async exchangeGoogleCode(code: string, redirectUri: string) {
    const clientId = String(
      process.env.GOOGLE_ADS_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '',
    ).trim();
    const clientSecret = String(
      process.env.GOOGLE_ADS_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '',
    ).trim();
    if (!clientId || !clientSecret) {
      throw new BadRequestException('google_ads_oauth_not_configured');
    }
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(30000),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!response.ok || !payload.access_token) {
      throw new BadRequestException(
        payload.error_description || 'google_ads_token_exchange_failed',
      );
    }
    return {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token || null,
      expiresIn: payload.expires_in,
    };
  }
}
