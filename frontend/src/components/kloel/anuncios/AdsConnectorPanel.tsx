'use client';

import { kloelT } from '@/lib/i18n/t';
import { colors, radius } from '@/lib/design-tokens';
import { apiFetch } from '@/lib/api';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MONO, SORA } from './AnunciosShared';

type AdsAccount = {
  accountId: string;
  accountName?: string | null;
};

type PlatformStatus = {
  connected: boolean;
  status: string;
  mode?: string | null;
  accounts: AdsAccount[];
  clientConfigured: boolean;
  testModeAvailable: boolean;
};

type ConnectorStatus = {
  enabled: boolean;
  maxDailyBudgetCents: number;
  platforms: {
    meta: PlatformStatus;
    google: PlatformStatus;
  };
};

const cardStyle = {
  background: 'var(--app-bg-card)',
  border: '1px solid var(--app-border-primary)',
  borderRadius: radius.md,
  padding: 16,
} as const;

const inputStyle = {
  width: '100%',
  marginTop: 6,
  marginBottom: 10,
  padding: '8px 10px',
  borderRadius: radius.sm,
  border: '1px solid var(--app-border-primary)',
  background: 'var(--app-bg-elevated)',
  color: 'var(--app-text-primary)',
  fontFamily: MONO,
} as const;

const buttonStyle = {
  padding: '8px 12px',
  border: 'none',
  borderRadius: radius.sm,
  background: colors.ember.primary,
  color: colors.text.inverted,
  fontFamily: SORA,
  fontWeight: 600,
  cursor: 'pointer',
} as const;

export function AdsConnectorPanel() {
  const [accessEnabled, setAccessEnabled] = useState<boolean | null>(null);
  const [status, setStatus] = useState<ConnectorStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [metaToken, setMetaToken] = useState('');
  const [metaAccountId, setMetaAccountId] = useState('');
  const [googleRefreshToken, setGoogleRefreshToken] = useState('');
  const [googleCustomerId, setGoogleCustomerId] = useState('');
  const [googleLoginCustomerId, setGoogleLoginCustomerId] = useState('');
  const searchParams = useSearchParams();
  const focusedPlatform = searchParams?.get('platform');

  const load = useCallback(async () => {
    const access = await apiFetch<{ enabled?: boolean }>('/ads-connector/access');
    const enabled = access.data?.enabled === true;
    setAccessEnabled(enabled);
    if (!enabled) {
      return;
    }
    const next = await apiFetch<ConnectorStatus>('/ads-connector/status');
    if (next.data) {
      setStatus(next.data);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  const run = useCallback(
    async (label: string, action: () => Promise<void>) => {
      setMessage(null);
      try {
        await action();
        await load();
        setMessage(label);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'ads_connector_request_failed');
      }
    },
    [load],
  );

  if (accessEnabled === false) {
    return null;
  }

  if (accessEnabled === null) {
    return (
      <div style={{ ...cardStyle, marginBottom: 16, fontFamily: SORA }}>
        {kloelT('Carregando conector de anuncios...')}
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 16, marginBottom: 20 }}>
      <div style={cardStyle}>
        <div style={{ fontFamily: SORA, fontWeight: 700, marginBottom: 6 }}>
          {kloelT('Conector MCP de anuncios')}
        </div>
        <div style={{ fontFamily: SORA, color: 'var(--app-text-secondary)' }}>
          {kloelT(
            'MVP liberado para testes. A IA pode ler campanhas e metricas, e so altera anuncios com confirmacao, dry-run e teto de orcamento.',
          )}
        </div>
        {status ? (
          <div style={{ marginTop: 8, fontFamily: MONO, color: 'var(--app-text-secondary)' }}>
            {kloelT('Teto diario')}: {status.maxDailyBudgetCents} {kloelT('centavos')}
          </div>
        ) : null}
        {message ? (
          <div role="status" style={{ marginTop: 8, fontFamily: SORA }}>
            {message}
          </div>
        ) : null}
        <div style={{ marginTop: 10 }}>
          <Link
            href="/settings?section=apps"
            style={{ color: colors.ember.primary, fontFamily: SORA }}
          >
            {kloelT('Voltar para Integracoes')}
          </Link>
        </div>
      </div>

      <PlatformCard
        title="Meta Ads"
        focused={focusedPlatform === 'meta'}
        platform={status?.platforms.meta}
        onConnectOauth={() =>
          run('Abrindo OAuth da Meta...', async () => {
            const response = await apiFetch<{ url?: string }>('/ads-connector/meta/url');
            if (!response.data?.url) {
              throw new Error(response.error || 'meta_oauth_url_unavailable');
            }
            window.location.assign(response.data.url);
          })
        }
        onTest={() =>
          run('Conexao Meta Ads testada.', async () => {
            const response = await apiFetch<{ ok?: boolean }>('/ads-connector/meta/test', {
              method: 'POST',
            });
            if (response.error) {
              throw new Error(response.error);
            }
          })
        }
        onDisconnect={() =>
          run('Meta Ads desconectado.', async () => {
            const response = await apiFetch('/ads-connector/meta', { method: 'DELETE' });
            if (response.error) {
              throw new Error(response.error);
            }
          })
        }
      >
        <label style={{ fontFamily: SORA }}>
          {kloelT('Marketing API Access Token')}
          <input
            value={metaToken}
            onChange={(event) => setMetaToken(event.target.value)}
            style={inputStyle}
            autoComplete="off"
          />
        </label>
        <label style={{ fontFamily: SORA }}>
          {kloelT('Ad Account ID')}
          <input
            value={metaAccountId}
            onChange={(event) => setMetaAccountId(event.target.value)}
            style={inputStyle}
            autoComplete="off"
          />
        </label>
        <button
          type="button"
          style={buttonStyle}
          onClick={() =>
            run('Meta Ads conectado em modo teste.', async () => {
              const response = await apiFetch('/ads-connector/meta/test-token', {
                method: 'POST',
                body: { accessToken: metaToken, adAccountId: metaAccountId },
              });
              if (response.error) {
                throw new Error(response.error);
              }
            })
          }
        >
          {kloelT('Conectar token de teste')}
        </button>
      </PlatformCard>

      <PlatformCard
        title="Google Ads"
        focused={focusedPlatform === 'google'}
        platform={status?.platforms.google}
        onConnectOauth={() =>
          run('Abrindo OAuth do Google Ads...', async () => {
            const response = await apiFetch<{ url?: string }>('/ads-connector/google/url');
            if (!response.data?.url) {
              throw new Error(response.error || 'google_oauth_url_unavailable');
            }
            window.location.assign(response.data.url);
          })
        }
        onTest={() =>
          run('Conexao Google Ads testada.', async () => {
            const response = await apiFetch<{ ok?: boolean }>('/ads-connector/google/test', {
              method: 'POST',
            });
            if (response.error) {
              throw new Error(response.error);
            }
          })
        }
        onDisconnect={() =>
          run('Google Ads desconectado.', async () => {
            const response = await apiFetch('/ads-connector/google', { method: 'DELETE' });
            if (response.error) {
              throw new Error(response.error);
            }
          })
        }
      >
        <label style={{ fontFamily: SORA }}>
          {kloelT('Refresh token')}
          <input
            value={googleRefreshToken}
            onChange={(event) => setGoogleRefreshToken(event.target.value)}
            style={inputStyle}
            autoComplete="off"
          />
        </label>
        <label style={{ fontFamily: SORA }}>
          {kloelT('Customer ID')}
          <input
            value={googleCustomerId}
            onChange={(event) => setGoogleCustomerId(event.target.value)}
            style={inputStyle}
            autoComplete="off"
          />
        </label>
        <label style={{ fontFamily: SORA }}>
          {kloelT('Login Customer ID (opcional)')}
          <input
            value={googleLoginCustomerId}
            onChange={(event) => setGoogleLoginCustomerId(event.target.value)}
            style={inputStyle}
            autoComplete="off"
          />
        </label>
        <button
          type="button"
          style={buttonStyle}
          onClick={() =>
            run('Google Ads conectado em modo teste.', async () => {
              const response = await apiFetch('/ads-connector/google/test-account', {
                method: 'POST',
                body: {
                  refreshToken: googleRefreshToken,
                  customerId: googleCustomerId,
                  loginCustomerId: googleLoginCustomerId,
                },
              });
              if (response.error) {
                throw new Error(response.error);
              }
            })
          }
        >
          {kloelT('Conectar conta de teste')}
        </button>
      </PlatformCard>
    </div>
  );
}

function PlatformCard({
  title,
  platform,
  focused = false,
  onConnectOauth,
  onTest,
  onDisconnect,
  children,
}: {
  title: string;
  platform?: PlatformStatus | undefined;
  focused?: boolean;
  onConnectOauth: () => void | Promise<void>;
  onTest: () => void | Promise<void>;
  onDisconnect: () => void | Promise<void>;
  children: React.ReactNode;
}) {
  return (
    <div
      id={title === 'Meta Ads' ? 'ads-connector-meta' : 'ads-connector-google'}
      style={{
        ...cardStyle,
        borderColor: focused ? colors.ember.primary : 'var(--app-border-primary)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div style={{ fontFamily: SORA, fontWeight: 700 }}>{kloelT(title)}</div>
        <div style={{ fontFamily: MONO, color: 'var(--app-text-secondary)' }}>
          {platform?.connected ? kloelT('conectado') : kloelT('desconectado')}
        </div>
      </div>
      <div style={{ fontFamily: SORA, color: 'var(--app-text-secondary)', marginBottom: 10 }}>
        {platform?.accounts?.length
          ? platform.accounts.map((account) => account.accountName || account.accountId).join(', ')
          : kloelT('Nenhuma conta conectada.')}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button type="button" style={buttonStyle} onClick={onConnectOauth}>
          {kloelT('Conectar com OAuth')}
        </button>
        <button type="button" style={buttonStyle} onClick={onTest} disabled={!platform?.connected}>
          {kloelT('Testar conexao')}
        </button>
        <button
          type="button"
          style={buttonStyle}
          onClick={onDisconnect}
          disabled={!platform?.connected}
        >
          {kloelT('Desconectar')}
        </button>
      </div>
      {children}
    </div>
  );
}
