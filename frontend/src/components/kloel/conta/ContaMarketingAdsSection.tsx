'use client';

import { colors, radius } from '@/lib/design-tokens';
import { swrFetcher } from '@/lib/fetcher';
import { kloelT } from '@/lib/i18n/t';
import useSWR from 'swr';
import { SORA } from './ContaConstants';
import { GoogleAdsLogo, MetaAdsLogo } from './ContaMarketingAdsLogos';

type AdsAccess = {
  enabled?: boolean;
};

type AdsPlatformStatus = {
  connected?: boolean;
  status?: string;
  accounts?: Array<{ accountId: string; accountName?: string | null }>;
};

type AdsConnectorStatus = {
  enabled?: boolean;
  platforms?: {
    meta?: AdsPlatformStatus;
    google?: AdsPlatformStatus;
  };
};

function statusLabel(loading: boolean, error: unknown, platform?: AdsPlatformStatus): string {
  if (loading) {
    return 'Carregando...';
  }
  if (error) {
    return 'Status indisponivel';
  }
  if (platform?.connected) {
    const account = platform.accounts?.[0];
    return account?.accountName || account?.accountId || 'Conectado';
  }
  return 'Desconectado';
}

function MarketingAdsCard({
  name,
  status,
  connected,
  logo,
  cta,
  onAction,
}: {
  name: string;
  status: string;
  connected: boolean;
  logo: React.ReactNode;
  cta: string;
  onAction: () => void;
}) {
  return (
    <div
      style={{
        background: 'var(--app-bg-card)',
        border: '1px solid var(--app-border-primary)',
        borderRadius: radius.md,
        padding: '14px 18px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: radius.sm,
            background: connected ? colors.semantic.success : 'var(--app-text-placeholder)',
          }}
        />
        <span style={{ color: 'var(--app-text-primary)', display: 'inline-flex' }}>{logo}</span>
        <div>
          <span
            style={{
              fontWeight: 500,
              color: 'var(--app-text-primary)',
              fontFamily: SORA,
              display: 'block',
            }}
          >
            {kloelT(name)}
          </span>
          <span
            style={{
              color: 'var(--app-text-secondary)',
              fontFamily: SORA,
            }}
          >
            {kloelT(status)}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        style={{
          padding: '8px 14px',
          background: 'transparent',
          border: '1px solid var(--app-border-primary)',
          borderRadius: radius.md,
          color: connected ? 'var(--app-text-primary)' : 'var(--app-text-secondary)',
          fontWeight: 600,
          cursor: 'pointer',
          fontFamily: SORA,
          whiteSpace: 'nowrap',
        }}
      >
        {kloelT(cta)}
      </button>
    </div>
  );
}

export function ContaMarketingAdsSection({ router }: { router: { push: (url: string) => void } }) {
  const {
    data: access,
    isLoading: accessLoading,
    error: accessError,
  } = useSWR<AdsAccess>('/ads-connector/access', swrFetcher);
  const enabled = access?.enabled === true;
  const {
    data: status,
    isLoading: statusLoading,
    error: statusError,
  } = useSWR<AdsConnectorStatus>(enabled ? '/ads-connector/status' : null, swrFetcher);

  if (accessLoading || accessError || !enabled) {
    return null;
  }

  const meta = status?.platforms?.meta;
  const google = status?.platforms?.google;
  const loading = statusLoading;

  return (
    <div style={{ marginBottom: 20 }}>
      <h3
        style={{
          fontWeight: 700,
          color: 'var(--app-text-primary)',
          margin: '0 0 12px',
          fontFamily: SORA,
        }}
      >
        {kloelT('Marketing')}
      </h3>
      <div style={{ display: 'grid', gap: 12 }}>
        <MarketingAdsCard
          name="Meta Ads"
          status={statusLabel(loading, statusError, meta)}
          connected={meta?.connected === true}
          logo={<MetaAdsLogo />}
          cta={meta?.connected ? 'Configurar Meta Ads' : 'Conectar Meta Ads'}
          onAction={() => router.push('/anuncios/conexoes?platform=meta')}
        />
        <MarketingAdsCard
          name="Google Ads"
          status={statusLabel(loading, statusError, google)}
          connected={google?.connected === true}
          logo={<GoogleAdsLogo />}
          cta={google?.connected ? 'Configurar Google Ads' : 'Conectar Google Ads'}
          onAction={() => router.push('/anuncios/conexoes?platform=google')}
        />
      </div>
    </div>
  );
}
