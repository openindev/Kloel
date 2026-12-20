import { Injectable } from '@nestjs/common';
import type {
  AdsAccountSummary,
  AdsAdSetSummary,
  AdsAdSummary,
  AdsCampaignSummary,
  AdsInsightsSummary,
} from './ads-connector.types';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_ADS_BASE_URL = 'https://googleads.googleapis.com';

function apiVersion(): string {
  const version = String(process.env.GOOGLE_ADS_API_VERSION || 'v18').trim();
  return /^v\d+(?:_\d+)?$/.test(version) ? version : 'v18';
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

function asNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

type SearchChunk = {
  results?: Array<Record<string, unknown>>;
};

@Injectable()
export class GoogleAdsConnectorClient {
  isConfigured(): boolean {
    return this.oauthConfigured() && this.developerTokenConfigured();
  }

  developerTokenConfigured(): boolean {
    return Boolean(String(process.env.GOOGLE_ADS_DEVELOPER_TOKEN || '').trim());
  }

  oauthConfigured(): boolean {
    return Boolean(
      String(process.env.GOOGLE_ADS_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim() &&
      String(process.env.GOOGLE_ADS_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    );
  }

  async refreshAccessToken(
    refreshToken: string,
  ): Promise<{ accessToken: string; expiresIn?: number }> {
    const clientId = String(
      process.env.GOOGLE_ADS_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '',
    ).trim();
    const clientSecret = String(
      process.env.GOOGLE_ADS_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '',
    ).trim();
    if (!clientId || !clientSecret) {
      throw new Error('google_ads_oauth_not_configured');
    }
    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(30000),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    };
    if (!response.ok || !payload.access_token) {
      throw new Error(
        payload.error_description || payload.error || 'google_ads_token_refresh_failed',
      );
    }
    return {
      accessToken: payload.access_token,
      ...(typeof payload.expires_in === 'number' ? { expiresIn: payload.expires_in } : {}),
    };
  }

  async adsFetch(
    path: string,
    accessToken: string,
    loginCustomerId: string | null | undefined,
    init?: RequestInit,
  ): Promise<Response> {
    const developerToken = String(process.env.GOOGLE_ADS_DEVELOPER_TOKEN || '').trim();
    if (!developerToken) {
      throw new Error('google_ads_developer_token_not_configured');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'developer-token': developerToken,
      'Content-Type': 'application/json',
    };
    const loginId = digits(
      String(loginCustomerId || process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || ''),
    );
    if (loginId) {
      headers['login-customer-id'] = loginId;
    }
    return fetch(`${GOOGLE_ADS_BASE_URL}/${apiVersion()}${path}`, {
      ...init,
      headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(30000),
    });
  }

  async search(
    accessToken: string,
    customerId: string,
    query: string,
    loginCustomerId?: string | null,
  ): Promise<Array<Record<string, unknown>>> {
    const response = await this.adsFetch(
      `/customers/${digits(customerId)}/googleAds:searchStream`,
      accessToken,
      loginCustomerId,
      { method: 'POST', body: JSON.stringify({ query }) },
    );
    const payload = (await response.json().catch(() => [])) as
      | SearchChunk[]
      | { error?: { message?: string } };
    if (!response.ok) {
      const message =
        !Array.isArray(payload) && payload.error?.message
          ? payload.error.message
          : `google_ads_http_${response.status}`;
      throw new Error(message);
    }
    const chunks = Array.isArray(payload) ? payload : [];
    return chunks.flatMap((chunk) => chunk.results || []);
  }

  async listAccessibleCustomers(
    accessToken: string,
    loginCustomerId?: string | null,
  ): Promise<AdsAccountSummary[]> {
    const response = await this.adsFetch(
      '/customers:listAccessibleCustomers',
      accessToken,
      loginCustomerId,
    );
    const payload = (await response.json().catch(() => ({}))) as {
      resourceNames?: string[];
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(payload.error?.message || `google_ads_http_${response.status}`);
    }
    return (payload.resourceNames || [])
      .map((name) => digits(name))
      .filter(Boolean)
      .map((accountId) => ({
        platform: 'google' as const,
        accountId,
        accountName: accountId,
        status: 'connected',
      }));
  }

  async listCampaigns(
    accessToken: string,
    customerId: string,
    loginCustomerId?: string | null,
  ): Promise<AdsCampaignSummary[]> {
    const rows = await this.search(
      accessToken,
      customerId,
      [
        'SELECT campaign.id, campaign.name, campaign.status,',
        'campaign_budget.amount_micros',
        'FROM campaign ORDER BY campaign.id LIMIT 50',
      ].join(' '),
      loginCustomerId,
    );
    return rows.map((row) => {
      const campaign = (row.campaign || {}) as { id?: string; name?: string; status?: string };
      const budget = (row.campaignBudget || row.campaign_budget || {}) as { amountMicros?: string };
      const micros = asNumber(budget.amountMicros);
      return {
        platform: 'google' as const,
        accountId: digits(customerId),
        campaignId: String(campaign.id || ''),
        name: campaign.name || null,
        status: campaign.status || null,
        dailyBudgetCents: micros > 0 ? Math.round(micros / 10_000) : null,
      };
    });
  }

  async listAdSets(
    accessToken: string,
    customerId: string,
    campaignId?: string,
    loginCustomerId?: string | null,
  ): Promise<AdsAdSetSummary[]> {
    const filter = campaignId ? `WHERE campaign.id = ${digits(campaignId)}` : '';
    const rows = await this.search(
      accessToken,
      customerId,
      `SELECT ad_group.id, ad_group.name, ad_group.status, campaign.id FROM ad_group ${filter} LIMIT 50`,
      loginCustomerId,
    );
    return rows.map((row) => {
      const adGroup = (row.adGroup || row.ad_group || {}) as {
        id?: string;
        name?: string;
        status?: string;
      };
      const campaign = (row.campaign || {}) as { id?: string };
      return {
        platform: 'google' as const,
        accountId: digits(customerId),
        campaignId: campaign.id ? String(campaign.id) : campaignId || null,
        adSetId: String(adGroup.id || ''),
        name: adGroup.name || null,
        status: adGroup.status || null,
      };
    });
  }

  async listAds(
    accessToken: string,
    customerId: string,
    campaignId?: string,
    adSetId?: string,
    loginCustomerId?: string | null,
  ): Promise<AdsAdSummary[]> {
    const filters = [
      campaignId ? `campaign.id = ${digits(campaignId)}` : '',
      adSetId ? `ad_group.id = ${digits(adSetId)}` : '',
    ].filter(Boolean);
    const where = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
    const rows = await this.search(
      accessToken,
      customerId,
      `SELECT ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.status, ad_group.id, campaign.id FROM ad_group_ad ${where} LIMIT 50`,
      loginCustomerId,
    );
    return rows.map((row) => {
      const adGroupAd = (row.adGroupAd || row.ad_group_ad || {}) as {
        status?: string;
        ad?: { id?: string; name?: string };
      };
      const adGroup = (row.adGroup || row.ad_group || {}) as { id?: string };
      const campaign = (row.campaign || {}) as { id?: string };
      return {
        platform: 'google' as const,
        accountId: digits(customerId),
        campaignId: campaign.id ? String(campaign.id) : campaignId || null,
        adSetId: adGroup.id ? String(adGroup.id) : adSetId || null,
        adId: String(adGroupAd.ad?.id || ''),
        name: adGroupAd.ad?.name || null,
        status: adGroupAd.status || null,
      };
    });
  }

  async getInsights(
    accessToken: string,
    customerId: string,
    since: string,
    until: string,
    campaignId?: string,
    loginCustomerId?: string | null,
  ): Promise<AdsInsightsSummary> {
    const from = campaignId ? 'campaign' : 'customer';
    const filter = campaignId ? `AND campaign.id = ${digits(campaignId)}` : '';
    const rows = await this.search(
      accessToken,
      customerId,
      [
        'SELECT metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.ctr,',
        'metrics.average_cpc, metrics.conversions, metrics.conversions_value',
        `FROM ${from} WHERE segments.date BETWEEN '${since}' AND '${until}' ${filter}`,
      ].join(' '),
      loginCustomerId,
    );
    const totals = rows.reduce<{
      spendMicros: number;
      impressions: number;
      clicks: number;
      conversions: number;
      revenue: number;
    }>(
      (acc, row) => {
        const metrics = (row.metrics || {}) as Record<string, unknown>;
        acc.spendMicros += asNumber(metrics.costMicros ?? metrics.cost_micros);
        acc.impressions += asNumber(metrics.impressions);
        acc.clicks += asNumber(metrics.clicks);
        acc.conversions += asNumber(metrics.conversions);
        acc.revenue += asNumber(metrics.conversionsValue ?? metrics.conversions_value);
        return acc;
      },
      { spendMicros: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 },
    );
    const spend = totals.spendMicros / 1_000_000;
    return {
      platform: 'google',
      accountId: digits(customerId),
      campaignId: campaignId || null,
      since,
      until,
      spend,
      impressions: totals.impressions,
      clicks: totals.clicks,
      ctr: totals.impressions > 0 ? totals.clicks / totals.impressions : 0,
      cpc: totals.clicks > 0 ? spend / totals.clicks : 0,
      conversions: totals.conversions,
      roas: spend > 0 ? totals.revenue / spend : 0,
    };
  }

  async mutate(
    accessToken: string,
    customerId: string,
    resource: string,
    operations: unknown[],
    loginCustomerId?: string | null,
  ) {
    const response = await this.adsFetch(
      `/customers/${digits(customerId)}/${resource}:mutate`,
      accessToken,
      loginCustomerId,
      { method: 'POST', body: JSON.stringify({ operations }) },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      results?: Array<{ resourceName?: string }>;
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(payload.error?.message || `google_ads_http_${response.status}`);
    }
    return payload;
  }
}
