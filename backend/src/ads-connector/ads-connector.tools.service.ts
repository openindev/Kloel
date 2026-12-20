import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { UnknownRecord } from '../common/types';
import { AdsConnectorAccessService } from './ads-connector.access';
import { asString, defaultDateRange } from './ads-connector.guardrails';
import { ADS_CONNECTOR_MCP_TOOLS } from './ads-connector.mcp-tools';
import { AdsConnectorService } from './ads-connector.service';
import { AdsConnectorStore } from './ads-connector.store';
import { AdsConnectorMutationsService } from './ads-connector.tools.mutations';
import type { AdsPlatform, ToolResult } from './ads-connector.types';
import { GoogleAdsConnectorClient } from './google-ads.client';
import { MetaAdsConnectorClient } from './meta-ads.client';

@Injectable()
export class AdsConnectorToolsService {
  constructor(
    private readonly access: AdsConnectorAccessService,
    private readonly connector: AdsConnectorService,
    private readonly store: AdsConnectorStore,
    private readonly meta: MetaAdsConnectorClient,
    private readonly google: GoogleAdsConnectorClient,
    private readonly mutations: AdsConnectorMutationsService,
    private readonly audit: AuditService,
  ) {}

  listTools() {
    return { tools: ADS_CONNECTOR_MCP_TOOLS };
  }

  async callTool(workspaceId: string, name: string, args: UnknownRecord = {}): Promise<ToolResult> {
    switch (name) {
      case 'ads.connection_status':
        return this.connectionStatus(workspaceId, args);
      case 'ads.list_accounts':
        return this.listAccounts(workspaceId, args);
      case 'ads.list_campaigns':
        return this.listCampaigns(workspaceId, args);
      case 'ads.list_adsets':
        return this.listAdSets(workspaceId, args);
      case 'ads.list_ads':
        return this.listAds(workspaceId, args);
      case 'ads.get_insights':
        return this.getInsights(workspaceId, args);
      case 'ads.pause_entity':
        return this.pauseEntity(workspaceId, args);
      case 'ads.activate_entity':
        return this.activateEntity(workspaceId, args);
      case 'ads.update_daily_budget':
        return this.updateDailyBudget(workspaceId, args);
      case 'ads.create_campaign':
        return this.createCampaign(workspaceId, args);
      default:
        return { success: false, error: 'unknown_ads_tool' };
    }
  }

  async connectionStatus(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.connection_status', args, async () => {
      const status = await this.connector.getStatus(workspaceId);
      return {
        success: true,
        data: status,
      };
    });
  }

  async listAccounts(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.list_accounts', args, async () => {
      const platform = this.readPlatform(args.platform);
      const accounts = [];
      if (!platform || platform === 'meta') {
        const token = await this.store.readMetaToken(workspaceId);
        if (token) {
          accounts.push(...(await this.meta.listAdAccounts(token)));
        }
      }
      if (!platform || platform === 'google') {
        try {
          const session = await this.connector.resolveGoogleSession(workspaceId);
          accounts.push(
            ...(await this.google.listAccessibleCustomers(
              session.accessToken,
              session.loginCustomerId,
            )),
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : 'google_ads_list_failed';
          if (message !== 'google_ads_not_connected') {
            throw error;
          }
        }
      }
      await this.store.upsertAccounts(workspaceId, accounts);
      return {
        success: true,
        data: { accounts },
      };
    });
  }

  async listCampaigns(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.list_campaigns', args, async () => {
      const platform = this.requirePlatform(args.platform);
      const accountId = await this.resolveAccountId(workspaceId, platform, args.accountId);
      if (platform === 'meta') {
        const token = await this.requireMetaToken(workspaceId);
        return {
          success: true,
          data: { campaigns: await this.meta.listCampaigns(token, accountId) },
        };
      }
      const session = await this.connector.resolveGoogleSession(workspaceId);
      return {
        success: true,
        data: {
          campaigns: await this.google.listCampaigns(
            session.accessToken,
            accountId,
            session.loginCustomerId,
          ),
        },
      };
    });
  }

  async listAdSets(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.list_adsets', args, async () => {
      const platform = this.requirePlatform(args.platform);
      const accountId = await this.resolveAccountId(workspaceId, platform, args.accountId);
      const campaignId = asString(args.campaignId) || undefined;
      if (platform === 'meta') {
        const token = await this.requireMetaToken(workspaceId);
        return {
          success: true,
          data: { adSets: await this.meta.listAdSets(token, accountId, campaignId) },
        };
      }
      const session = await this.connector.resolveGoogleSession(workspaceId);
      return {
        success: true,
        data: {
          adSets: await this.google.listAdSets(
            session.accessToken,
            accountId,
            campaignId,
            session.loginCustomerId,
          ),
        },
      };
    });
  }

  async listAds(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.list_ads', args, async () => {
      const platform = this.requirePlatform(args.platform);
      const accountId = await this.resolveAccountId(workspaceId, platform, args.accountId);
      const campaignId = asString(args.campaignId) || undefined;
      const adSetId = asString(args.adSetId) || undefined;
      if (platform === 'meta') {
        const token = await this.requireMetaToken(workspaceId);
        return {
          success: true,
          data: { ads: await this.meta.listAds(token, accountId, campaignId, adSetId) },
        };
      }
      const session = await this.connector.resolveGoogleSession(workspaceId);
      return {
        success: true,
        data: {
          ads: await this.google.listAds(
            session.accessToken,
            accountId,
            campaignId,
            adSetId,
            session.loginCustomerId,
          ),
        },
      };
    });
  }

  pauseEntity(workspaceId: string, args: UnknownRecord = {}) {
    return this.mutations.setEntityStatus(workspaceId, args, 'PAUSED');
  }

  activateEntity(workspaceId: string, args: UnknownRecord = {}) {
    return this.mutations.setEntityStatus(workspaceId, args, 'ACTIVE');
  }

  updateDailyBudget(workspaceId: string, args: UnknownRecord = {}) {
    return this.mutations.updateDailyBudget(workspaceId, args);
  }

  createCampaign(workspaceId: string, args: UnknownRecord = {}) {
    return this.mutations.createCampaign(workspaceId, args);
  }

  async getInsights(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.get_insights', args, async () => {
      const platform = this.requirePlatform(args.platform);
      const accountId = await this.resolveAccountId(workspaceId, platform, args.accountId);
      const range = defaultDateRange(args.since, args.until);
      const campaignId = asString(args.campaignId) || undefined;
      if (platform === 'meta') {
        const token = await this.requireMetaToken(workspaceId);
        return {
          success: true,
          data: await this.meta.getInsights(token, accountId, range.since, range.until, campaignId),
        };
      }
      const session = await this.connector.resolveGoogleSession(workspaceId);
      return {
        success: true,
        data: await this.google.getInsights(
          session.accessToken,
          accountId,
          range.since,
          range.until,
          campaignId,
          session.loginCustomerId,
        ),
      };
    });
  }

  private async run(
    workspaceId: string,
    toolName: string,
    args: UnknownRecord,
    execute: () => Promise<ToolResult>,
  ): Promise<ToolResult> {
    const enabled = await this.access.isWorkspaceEnabled(workspaceId);
    if (!enabled) {
      return { success: false, error: 'ads_connector_mvp_not_enabled' };
    }
    try {
      const result = await execute();
      await this.audit.log({
        workspaceId,
        action: 'ADS_CONNECTOR_TOOL',
        resource: 'AdsConnectorTool',
        resourceId: toolName,
        details: {
          toolName,
          success: result.success,
          error: result.success ? null : result.error,
          argKeys: Object.keys(args),
        },
      });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ads_tool_failed';
      await this.audit.log({
        workspaceId,
        action: 'ADS_CONNECTOR_TOOL_FAILED',
        resource: 'AdsConnectorTool',
        resourceId: toolName,
        details: { toolName, error: message },
      });
      return { success: false, error: message };
    }
  }

  private readPlatform(value: unknown): AdsPlatform | null {
    const platform = asString(value).toLowerCase();
    if (platform === 'meta' || platform === 'google') {
      return platform;
    }
    return null;
  }

  private requirePlatform(value: unknown): AdsPlatform {
    const platform = this.readPlatform(value);
    if (!platform) {
      throw new Error('platform_required');
    }
    return platform;
  }

  private async requireMetaToken(workspaceId: string): Promise<string> {
    const token = await this.store.readMetaToken(workspaceId);
    if (!token) {
      throw new Error('meta_ads_not_connected');
    }
    return token;
  }

  private async resolveAccountId(
    workspaceId: string,
    platform: AdsPlatform,
    rawAccountId: unknown,
  ): Promise<string> {
    const explicit = asString(rawAccountId).replace(/^act_/, '');
    if (explicit) {
      return explicit;
    }
    const stored = await this.store.listStoredAccounts(workspaceId, platform);
    if (stored[0]?.accountId) {
      return stored[0].accountId;
    }
    throw new Error('account_id_required');
  }
}
