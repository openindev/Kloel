import { Injectable } from '@nestjs/common';
import type {
  AdsAccountSummary,
  AdsAdSetSummary,
  AdsAdSummary,
  AdsCampaignSummary,
  AdsInsightsSummary,
} from './ads-connector.types';

type GraphList<T> = { data?: T[]; error?: { message?: string } };

function graphVersion(): string {
  return String(process.env.META_GRAPH_API_VERSION || 'v21.0').trim() || 'v21.0';
}

function normalizeAdAccountId(accountId: string): string {
  return accountId.replace(/^act_/, '').trim();
}

function asNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function readActionValue(
  actions: Array<{ action_type?: string; value?: string }> | undefined,
  types: string[],
): number {
  if (!Array.isArray(actions)) {
    return 0;
  }
  return actions
    .filter((action) => types.includes(String(action.action_type || '')))
    .reduce((sum, action) => sum + asNumber(action.value), 0);
}

@Injectable()
export class MetaAdsConnectorClient {
  isConfigured(): boolean {
    return Boolean(String(process.env.META_APP_ID || '').trim());
  }

  async graphGet<T>(
    path: string,
    accessToken: string,
    params: Record<string, string> = {},
  ): Promise<T> {
    const url = new URL(`https://graph.facebook.com/${graphVersion()}/${path.replace(/^\//, '')}`);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    if (accessToken) {
      url.searchParams.set('access_token', accessToken);
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    const payload = (await response.json().catch(() => ({}))) as T & {
      error?: { message?: string };
    };
    if (!response.ok || payload.error) {
      throw new Error(payload.error?.message || `meta_graph_http_${response.status}`);
    }
    return payload;
  }

  async graphPost<T>(path: string, accessToken: string, body: Record<string, string>): Promise<T> {
    const url = new URL(`https://graph.facebook.com/${graphVersion()}/${path.replace(/^\//, '')}`);
    const form = new URLSearchParams({ ...body, access_token: accessToken });
    const response = await fetch(url, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30000),
    });
    const payload = (await response.json().catch(() => ({}))) as T & {
      error?: { message?: string };
    };
    if (!response.ok || payload.error) {
      throw new Error(payload.error?.message || `meta_graph_http_${response.status}`);
    }
    return payload;
  }

  async exchangeCode(
    code: string,
    redirectUri: string,
  ): Promise<{ accessToken: string; expiresIn?: number }> {
    const appId = String(process.env.META_APP_ID || '').trim();
    const appSecret = String(process.env.META_APP_SECRET || '').trim();
    if (!appId || !appSecret) {
      throw new Error('meta_app_not_configured');
    }
    const shortLived = await this.graphGet<{ access_token?: string; expires_in?: number }>(
      'oauth/access_token',
      '',
      {
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code,
      },
    );
    if (!shortLived.access_token) {
      throw new Error('meta_token_exchange_failed');
    }
    try {
      const longLived = await this.graphGet<{ access_token?: string; expires_in?: number }>(
        'oauth/access_token',
        '',
        {
          grant_type: 'fb_exchange_token',
          client_id: appId,
          client_secret: appSecret,
          fb_exchange_token: shortLived.access_token,
        },
      );
      return {
        accessToken: longLived.access_token || shortLived.access_token,
        ...(typeof longLived.expires_in === 'number'
          ? { expiresIn: longLived.expires_in }
          : typeof shortLived.expires_in === 'number'
            ? { expiresIn: shortLived.expires_in }
            : {}),
      };
    } catch {
      return {
        accessToken: shortLived.access_token,
        ...(typeof shortLived.expires_in === 'number' ? { expiresIn: shortLived.expires_in } : {}),
      };
    }
  }

  async listAdAccounts(accessToken: string): Promise<AdsAccountSummary[]> {
    const payload = await this.graphGet<
      GraphList<{ id?: string; account_id?: string; name?: string; account_status?: number }>
    >('me/adaccounts', accessToken, { fields: 'id,account_id,name,account_status', limit: '50' });
    return (payload.data || []).map((row) => ({
      platform: 'meta' as const,
      accountId: normalizeAdAccountId(String(row.account_id || row.id || '')),
      accountName: row.name || null,
      status: row.account_status != null ? String(row.account_status) : 'connected',
    }));
  }

  async pingAccount(accessToken: string, accountId: string): Promise<AdsAccountSummary> {
    const id = normalizeAdAccountId(accountId);
    const payload = await this.graphGet<{ id?: string; name?: string; account_status?: number }>(
      `act_${id}`,
      accessToken,
      { fields: 'id,name,account_status' },
    );
    return {
      platform: 'meta',
      accountId: id,
      accountName: payload.name || null,
      status: payload.account_status != null ? String(payload.account_status) : 'connected',
    };
  }

  async listCampaigns(accessToken: string, accountId: string): Promise<AdsCampaignSummary[]> {
    const id = normalizeAdAccountId(accountId);
    const payload = await this.graphGet<
      GraphList<{ id?: string; name?: string; status?: string; daily_budget?: string }>
    >(`act_${id}/campaigns`, accessToken, {
      fields: 'id,name,status,daily_budget',
      limit: '50',
    });
    return (payload.data || []).map((row) => ({
      platform: 'meta' as const,
      accountId: id,
      campaignId: String(row.id || ''),
      name: row.name || null,
      status: row.status || null,
      dailyBudgetCents: row.daily_budget ? asNumber(row.daily_budget) : null,
    }));
  }

  async listAdSets(
    accessToken: string,
    accountId: string,
    campaignId?: string,
  ): Promise<AdsAdSetSummary[]> {
    const id = normalizeAdAccountId(accountId);
    const path = campaignId ? `${campaignId}/adsets` : `act_${id}/adsets`;
    const payload = await this.graphGet<
      GraphList<{
        id?: string;
        name?: string;
        status?: string;
        campaign_id?: string;
        daily_budget?: string;
      }>
    >(path, accessToken, { fields: 'id,name,status,campaign_id,daily_budget', limit: '50' });
    return (payload.data || []).map((row) => ({
      platform: 'meta' as const,
      accountId: id,
      campaignId: row.campaign_id || campaignId || null,
      adSetId: String(row.id || ''),
      name: row.name || null,
      status: row.status || null,
      dailyBudgetCents: row.daily_budget ? asNumber(row.daily_budget) : null,
    }));
  }

  async listAds(
    accessToken: string,
    accountId: string,
    campaignId?: string,
    adSetId?: string,
  ): Promise<AdsAdSummary[]> {
    const id = normalizeAdAccountId(accountId);
    const path = adSetId ? `${adSetId}/ads` : campaignId ? `${campaignId}/ads` : `act_${id}/ads`;
    const payload = await this.graphGet<
      GraphList<{
        id?: string;
        name?: string;
        status?: string;
        campaign_id?: string;
        adset_id?: string;
      }>
    >(path, accessToken, { fields: 'id,name,status,campaign_id,adset_id', limit: '50' });
    return (payload.data || []).map((row) => ({
      platform: 'meta' as const,
      accountId: id,
      campaignId: row.campaign_id || campaignId || null,
      adSetId: row.adset_id || adSetId || null,
      adId: String(row.id || ''),
      name: row.name || null,
      status: row.status || null,
    }));
  }

  async getInsights(
    accessToken: string,
    accountId: string,
    since: string,
    until: string,
    campaignId?: string,
  ): Promise<AdsInsightsSummary> {
    const id = normalizeAdAccountId(accountId);
    const path = campaignId ? `${campaignId}/insights` : `act_${id}/insights`;
    const payload = await this.graphGet<
      GraphList<{
        spend?: string;
        impressions?: string;
        clicks?: string;
        ctr?: string;
        cpc?: string;
        actions?: Array<{ action_type?: string; value?: string }>;
        action_values?: Array<{ action_type?: string; value?: string }>;
      }>
    >(path, accessToken, {
      fields: 'spend,impressions,clicks,ctr,cpc,actions,action_values',
      time_range: JSON.stringify({ since, until }),
      level: campaignId ? 'campaign' : 'account',
    });
    const row = payload.data?.[0] || {};
    const spend = asNumber(row.spend);
    const conversions = readActionValue(row.actions, [
      'purchase',
      'omni_purchase',
      'offsite_conversion.fb_pixel_purchase',
      'lead',
    ]);
    const revenue = readActionValue(row.action_values, [
      'purchase',
      'omni_purchase',
      'offsite_conversion.fb_pixel_purchase',
    ]);
    return {
      platform: 'meta',
      accountId: id,
      campaignId: campaignId || null,
      since,
      until,
      spend,
      impressions: asNumber(row.impressions),
      clicks: asNumber(row.clicks),
      ctr: asNumber(row.ctr),
      cpc: asNumber(row.cpc),
      conversions,
      roas: spend > 0 ? revenue / spend : 0,
    };
  }

  async updateStatus(accessToken: string, entityId: string, status: 'ACTIVE' | 'PAUSED') {
    return this.graphPost<{ success?: boolean }>(entityId, accessToken, { status });
  }

  async updateDailyBudget(accessToken: string, entityId: string, dailyBudgetCents: number) {
    return this.graphPost<{ success?: boolean }>(entityId, accessToken, {
      daily_budget: String(Math.round(dailyBudgetCents)),
    });
  }

  async createCampaignPaused(
    accessToken: string,
    accountId: string,
    name: string,
    dailyBudgetCents: number,
    objective: string,
  ) {
    const id = normalizeAdAccountId(accountId);
    return this.graphPost<{ id?: string }>(`act_${id}/campaigns`, accessToken, {
      name,
      objective: objective || 'OUTCOME_TRAFFIC',
      status: 'PAUSED',
      special_ad_categories: '[]',
      daily_budget: String(Math.round(dailyBudgetCents)),
      is_adset_budget_sharing_enabled: 'false',
    });
  }
}
