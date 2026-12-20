import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { UnknownRecord } from '../common/types';
import { AdsConnectorAccessService } from './ads-connector.access';
import {
  asBoolean,
  asNumber,
  asString,
  evaluateBudgetCap,
  evaluateMutationGuardrails,
  forcePausedStatus,
  readMaxDailyBudgetCents,
} from './ads-connector.guardrails';
import { AdsConnectorService } from './ads-connector.service';
import { AdsConnectorStore } from './ads-connector.store';
import type { AdsPlatform, ToolResult } from './ads-connector.types';
import { GoogleAdsConnectorClient } from './google-ads.client';
import { MetaAdsConnectorClient } from './meta-ads.client';

@Injectable()
export class AdsConnectorMutationsService {
  constructor(
    private readonly access: AdsConnectorAccessService,
    private readonly connector: AdsConnectorService,
    private readonly store: AdsConnectorStore,
    private readonly meta: MetaAdsConnectorClient,
    private readonly google: GoogleAdsConnectorClient,
    private readonly audit: AuditService,
  ) {}

  async setEntityStatus(
    workspaceId: string,
    args: UnknownRecord,
    status: 'ACTIVE' | 'PAUSED',
  ): Promise<ToolResult> {
    const toolName = status === 'PAUSED' ? 'ads.pause_entity' : 'ads.activate_entity';
    return this.run(workspaceId, toolName, args, async () => {
      const guard = evaluateMutationGuardrails({
        dryRun: asBoolean(args.dryRun),
        confirm: asBoolean(args.confirm),
      });
      if (!guard.ok) {
        return {
          success: false,
          error: guard.error,
          requiresConfirmation: guard.requiresConfirmation,
          preview: { action: toolName, status, entityId: asString(args.entityId) },
        };
      }
      const platform = this.requirePlatform(args.platform);
      const entityId = asString(args.entityId);
      if (!entityId) {
        return { success: false, error: 'entity_id_required' };
      }
      if (guard.dryRun) {
        return {
          success: true,
          dryRun: true,
          data: { platform, entityId, status },
          message: 'dry_run_no_provider_call',
        };
      }
      if (platform === 'meta') {
        const token = await this.requireMetaToken(workspaceId);
        await this.meta.updateStatus(token, entityId, status);
      } else {
        await this.mutateGoogleStatus(workspaceId, args, status);
      }
      return {
        success: true,
        data: { platform, entityId, status },
      };
    });
  }

  async updateDailyBudget(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.update_daily_budget', args, async () => {
      const dailyBudgetCents = asNumber(args.dailyBudgetCents);
      const cap = evaluateBudgetCap(dailyBudgetCents ?? 0, readMaxDailyBudgetCents());
      if (!cap.ok) {
        return { success: false, error: cap.error };
      }
      const guard = evaluateMutationGuardrails({
        dryRun: asBoolean(args.dryRun),
        confirm: asBoolean(args.confirm),
      });
      if (!guard.ok) {
        return {
          success: false,
          error: guard.error,
          requiresConfirmation: guard.requiresConfirmation,
          preview: { dailyBudgetCents, maxDailyBudgetCents: readMaxDailyBudgetCents() },
        };
      }
      const platform = this.requirePlatform(args.platform);
      const entityId = asString(args.entityId);
      if (!entityId) {
        return { success: false, error: 'entity_id_required' };
      }
      if (guard.dryRun) {
        return {
          success: true,
          dryRun: true,
          data: { platform, entityId, dailyBudgetCents },
        };
      }
      if (platform === 'meta') {
        const token = await this.requireMetaToken(workspaceId);
        await this.meta.updateDailyBudget(token, entityId, dailyBudgetCents as number);
      } else {
        const accountId = await this.resolveAccountId(workspaceId, platform, args.accountId);
        const session = await this.connector.resolveGoogleSession(workspaceId);
        await this.google.mutate(
          session.accessToken,
          accountId,
          'campaignBudgets',
          [
            {
              update: {
                resourceName: `customers/${accountId}/campaignBudgets/${entityId}`,
                amountMicros: String(Math.round((dailyBudgetCents as number) * 10_000)),
              },
              updateMask: 'amount_micros',
            },
          ],
          session.loginCustomerId,
        );
      }
      return {
        success: true,
        data: { platform, entityId, dailyBudgetCents },
      };
    });
  }

  async createCampaign(workspaceId: string, args: UnknownRecord = {}): Promise<ToolResult> {
    return this.run(workspaceId, 'ads.create_campaign', args, async () => {
      const name = asString(args.name);
      if (!name) {
        return { success: false, error: 'campaign_name_required' };
      }
      const dailyBudgetCents = asNumber(args.dailyBudgetCents) ?? 1000;
      const cap = evaluateBudgetCap(dailyBudgetCents, readMaxDailyBudgetCents());
      if (!cap.ok) {
        return { success: false, error: cap.error };
      }
      const guard = evaluateMutationGuardrails({
        dryRun: asBoolean(args.dryRun),
        confirm: asBoolean(args.confirm),
      });
      const status = forcePausedStatus();
      if (!guard.ok) {
        return {
          success: false,
          error: guard.error,
          requiresConfirmation: guard.requiresConfirmation,
          preview: { name, status, dailyBudgetCents },
        };
      }
      const platform = this.requirePlatform(args.platform);
      const accountId = await this.resolveAccountId(workspaceId, platform, args.accountId);
      if (guard.dryRun) {
        return {
          success: true,
          dryRun: true,
          data: { platform, accountId, name, status, dailyBudgetCents },
        };
      }
      if (platform === 'meta') {
        const token = await this.requireMetaToken(workspaceId);
        const created = await this.meta.createCampaignPaused(
          token,
          accountId,
          name,
          dailyBudgetCents,
          asString(args.objective) || 'OUTCOME_TRAFFIC',
        );
        return {
          success: true,
          data: { platform, accountId, campaignId: created.id, status },
        };
      }
      const created = await this.createGoogleCampaignPaused(
        workspaceId,
        accountId,
        name,
        dailyBudgetCents,
      );
      return {
        success: true,
        data: { platform, accountId, ...created, status },
      };
    });
  }

  private async mutateGoogleStatus(
    workspaceId: string,
    args: UnknownRecord,
    status: 'ACTIVE' | 'PAUSED',
  ) {
    const accountId = await this.resolveAccountId(workspaceId, 'google', args.accountId);
    const session = await this.connector.resolveGoogleSession(workspaceId);
    const entityType = asString(args.entityType) || 'campaign';
    const entityId = asString(args.entityId);
    const googleStatus = status === 'ACTIVE' ? 'ENABLED' : 'PAUSED';
    const resource =
      entityType === 'adset' ? 'adGroups' : entityType === 'ad' ? 'adGroupAds' : 'campaigns';
    const path =
      entityType === 'adset' ? 'adGroups' : entityType === 'ad' ? 'adGroupAds' : 'campaigns';
    await this.google.mutate(
      session.accessToken,
      accountId,
      resource,
      [
        {
          update: {
            resourceName: `customers/${accountId}/${path}/${entityId}`,
            status: googleStatus,
          },
          updateMask: 'status',
        },
      ],
      session.loginCustomerId,
    );
  }

  private async createGoogleCampaignPaused(
    workspaceId: string,
    accountId: string,
    name: string,
    dailyBudgetCents: number,
  ) {
    const session = await this.connector.resolveGoogleSession(workspaceId);
    const budget = await this.google.mutate(
      session.accessToken,
      accountId,
      'campaignBudgets',
      [
        {
          create: {
            name: `${name} budget`,
            amountMicros: String(Math.round(dailyBudgetCents * 10_000)),
            deliveryMethod: 'STANDARD',
            explicitlyShared: false,
          },
        },
      ],
      session.loginCustomerId,
    );
    const budgetResource = budget.results?.[0]?.resourceName;
    if (!budgetResource) {
      throw new Error('google_ads_budget_create_failed');
    }
    const campaign = await this.google.mutate(
      session.accessToken,
      accountId,
      'campaigns',
      [
        {
          create: {
            name,
            status: 'PAUSED',
            advertisingChannelType: 'SEARCH',
            campaignBudget: budgetResource,
            manualCpc: {},
            networkSettings: {
              targetGoogleSearch: true,
              targetSearchNetwork: true,
              targetContentNetwork: false,
            },
          },
        },
      ],
      session.loginCustomerId,
    );
    return { campaignId: campaign.results?.[0]?.resourceName || null, budgetResource };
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
          dryRun: result.success ? result.dryRun === true : false,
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

  private requirePlatform(value: unknown): AdsPlatform {
    const platform = asString(value).toLowerCase();
    if (platform === 'meta' || platform === 'google') {
      return platform;
    }
    throw new Error('platform_required');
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
