import { createHmac, timingSafeEqual } from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;

export type AdsOAuthState = {
  workspaceId: string;
  platform: 'meta' | 'google';
  ts: number;
};

function stateSecret(): string {
  return (
    String(process.env.ADS_CONNECTOR_STATE_SECRET || '').trim() ||
    String(process.env.JWT_SECRET || '').trim() ||
    'ads-connector-dev-state'
  );
}

export function signAdsOAuthState(payload: AdsOAuthState): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', stateSecret()).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyAdsOAuthState(rawState: unknown): AdsOAuthState | null {
  const state = typeof rawState === 'string' ? rawState.trim() : '';
  const [encoded, signature] = state.split('.');
  if (!encoded || !signature) {
    return null;
  }
  const expected = createHmac('sha256', stateSecret()).update(encoded).digest('base64url');
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdsOAuthState;
    if (!parsed.workspaceId || (parsed.platform !== 'meta' && parsed.platform !== 'google')) {
      return null;
    }
    if (!Number.isFinite(parsed.ts) || Date.now() - parsed.ts > STATE_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function resolveFrontendUrl(): string {
  return (
    String(process.env.FRONTEND_URL || '').trim() ||
    String(process.env.NEXT_PUBLIC_APP_URL || '').trim() ||
    'https://app.kloel.com'
  ).replace(/\/+$/, '');
}

export function resolveMetaAdsRedirectUri(): string {
  return (
    String(process.env.META_ADS_OAUTH_REDIRECT_URI || '').trim() ||
    `${resolveFrontendUrl()}/integrations/meta-ads/callback`
  );
}

export function resolveGoogleAdsRedirectUri(): string {
  return (
    String(process.env.GOOGLE_ADS_REDIRECT_URI || '').trim() ||
    `${resolveFrontendUrl()}/integrations/google-ads/callback`
  );
}

export function buildMetaAdsAuthUrl(workspaceId: string): { url: string; redirectUri: string } {
  const appId = String(process.env.META_APP_ID || '').trim();
  if (!appId) {
    throw new Error('meta_app_not_configured');
  }
  const redirectUri = resolveMetaAdsRedirectUri();
  const version = String(process.env.META_GRAPH_API_VERSION || 'v21.0').trim() || 'v21.0';
  const url = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
  url.searchParams.set('client_id', appId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set(
    'state',
    signAdsOAuthState({ workspaceId, platform: 'meta', ts: Date.now() }),
  );
  url.searchParams.set('scope', 'ads_management,ads_read,business_management');
  url.searchParams.set('response_type', 'code');
  return { url: url.toString(), redirectUri };
}

export function buildGoogleAdsAuthUrl(workspaceId: string): { url: string; redirectUri: string } {
  const clientId = String(
    process.env.GOOGLE_ADS_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '',
  ).trim();
  if (!clientId) {
    throw new Error('google_ads_oauth_not_configured');
  }
  const redirectUri = resolveGoogleAdsRedirectUri();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('scope', 'https://www.googleapis.com/auth/adwords');
  url.searchParams.set(
    'state',
    signAdsOAuthState({ workspaceId, platform: 'google', ts: Date.now() }),
  );
  return { url: url.toString(), redirectUri };
}
