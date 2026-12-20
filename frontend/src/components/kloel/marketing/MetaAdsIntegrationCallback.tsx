'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { kloelT } from '@/lib/i18n/t';
import { colors, radius } from '@/lib/design-tokens';

export function MetaAdsIntegrationCallback() {
  const [status, setStatus] = useState('Finalizando conexao Meta Ads...');
  const params = useMemo(
    () =>
      typeof window === 'undefined'
        ? new URLSearchParams()
        : new URLSearchParams(window.location.search),
    [],
  );

  useEffect(() => {
    const code = params.get('code') || '';
    const state = params.get('state') || '';
    if (!code) {
      queueMicrotask(() => setStatus('Meta Ads nao retornou codigo de autorizacao.'));
      return;
    }

    void apiFetch<{ connected?: boolean }>('/ads-connector/meta/complete', {
      method: 'POST',
      body: {
        code,
        state,
        redirectUri: `${window.location.origin}/integrations/meta-ads/callback`,
      },
    })
      .then((response) => {
        if (response.error) {
          setStatus(response.error);
          return;
        }
        if (response.data?.connected === true) {
          setStatus('Meta Ads conectado com sucesso.');
          return;
        }
        setStatus('Falha ao conectar Meta Ads.');
      })
      .catch(() => {
        setStatus('Falha ao finalizar conexao Meta Ads.');
      });
  }, [params]);

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: 'var(--app-bg-primary)',
        color: 'var(--app-text-primary)',
        fontFamily: "'Sora', sans-serif",
        padding: 24,
      }}
    >
      <div
        style={{
          maxWidth: 520,
          textAlign: 'center',
          border: '1px solid var(--app-border-primary)',
          borderRadius: radius.md,
          padding: 24,
        }}
      >
        <h1>{kloelT('Meta Ads')}</h1>
        <p>{status}</p>
        <Link
          href="/anuncios/conexoes?platform=meta"
          style={{ color: colors.ember.primary, fontWeight: 700 }}
        >
          {kloelT('Voltar para conexoes de anuncios')}
        </Link>
        <div style={{ marginTop: 10 }}>
          <Link
            href="/settings?section=apps"
            style={{ color: colors.ember.primary, fontWeight: 700 }}
          >
            {kloelT('Voltar para Integracoes')}
          </Link>
        </div>
      </div>
    </main>
  );
}
