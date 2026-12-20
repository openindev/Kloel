import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export const ADS_CONNECTOR_DEFAULT_EMAIL = 'parise.angelo@gmail.com';
export const ADS_CONNECTOR_MVP_EMAILS_ENV = 'ADS_CONNECTOR_MVP_EMAILS';

export function parseAdsConnectorAllowlist(
  raw: string | undefined = process.env[ADS_CONNECTOR_MVP_EMAILS_ENV],
): string[] {
  const source = String(raw ?? '').trim();
  const values = (source || ADS_CONNECTOR_DEFAULT_EMAIL)
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return values.length > 0 ? values : [ADS_CONNECTOR_DEFAULT_EMAIL];
}

export function isAdsConnectorEmailAllowed(
  email: string | null | undefined,
  allowlist: string[] = parseAdsConnectorAllowlist(),
): boolean {
  if (allowlist.includes('*')) {
    return true;
  }
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  return Boolean(normalized) && allowlist.includes(normalized);
}

@Injectable()
export class AdsConnectorAccessService {
  constructor(private readonly prisma: PrismaService) {}

  allowlist(): string[] {
    return parseAdsConnectorAllowlist();
  }

  isEmailAllowed(email: string | null | undefined): boolean {
    return isAdsConnectorEmailAllowed(email, this.allowlist());
  }

  async isWorkspaceEnabled(workspaceId: string, email?: string | null): Promise<boolean> {
    if (this.isEmailAllowed(email)) {
      return true;
    }
    if (!workspaceId) {
      return false;
    }
    const agents = await this.prisma.agent.findMany({
      where: { workspaceId, deletedAt: null },
      select: { email: true },
    });
    return agents.some((agent) => this.isEmailAllowed(agent.email));
  }

  async assertWorkspaceEnabled(workspaceId: string, email?: string | null): Promise<void> {
    const enabled = await this.isWorkspaceEnabled(workspaceId, email);
    if (!enabled) {
      throw new ForbiddenException('ads_connector_mvp_not_enabled');
    }
  }
}
