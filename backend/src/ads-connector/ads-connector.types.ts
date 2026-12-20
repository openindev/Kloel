export type AdsPlatform = 'meta' | 'google';

export type AdsAccountSummary = {
  platform: AdsPlatform;
  accountId: string;
  accountName?: string | null;
  status?: string | null;
};

export type AdsCampaignSummary = {
  platform: AdsPlatform;
  accountId: string;
  campaignId: string;
  name?: string | null;
  status?: string | null;
  dailyBudgetCents?: number | null;
};

export type AdsAdSetSummary = {
  platform: AdsPlatform;
  accountId: string;
  campaignId?: string | null;
  adSetId: string;
  name?: string | null;
  status?: string | null;
  dailyBudgetCents?: number | null;
};

export type AdsAdSummary = {
  platform: AdsPlatform;
  accountId: string;
  campaignId?: string | null;
  adSetId?: string | null;
  adId: string;
  name?: string | null;
  status?: string | null;
};

export type AdsInsightsSummary = {
  platform: AdsPlatform;
  accountId: string;
  campaignId?: string | null;
  since: string;
  until: string;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  cpc: number;
  conversions: number;
  roas: number;
};

export type AdsConnectorPlatformStatus = {
  platform: AdsPlatform;
  connected: boolean;
  status: string;
  mode?: string | null;
  accounts: AdsAccountSummary[];
  clientConfigured: boolean;
  testModeAvailable: boolean;
};

export type ToolSuccess<T> = {
  success: true;
  data: T;
  dryRun?: boolean;
  message?: string;
};

export type ToolFailure = {
  success: false;
  error: string;
  requiresConfirmation?: boolean;
  preview?: unknown;
};

export type ToolResult<T = unknown> = ToolSuccess<T> | ToolFailure;
