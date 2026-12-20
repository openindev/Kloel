import { decryptMetaToken, encryptMetaToken } from '../integrations/meta-token-crypto';
import {
  decryptGoogleAdsTokenOrPlain,
  encryptGoogleAdsTokenOrPlain,
} from '../integrations/google-ads.helpers';

export const META_ADS_PLATFORM = 'meta_ads';
export const GOOGLE_ADS_CONNECTOR_PLATFORM = 'google';

export function encryptMetaAdsToken(token: string): string {
  return encryptMetaToken(token) || token;
}

export function decryptMetaAdsToken(token: string | null | undefined): string {
  return decryptMetaToken(token) || token || '';
}

export function encryptGoogleConnectorToken(token: string): string {
  return encryptGoogleAdsTokenOrPlain(token) || token;
}

export function decryptGoogleConnectorToken(token: string | null | undefined): string {
  return decryptGoogleAdsTokenOrPlain(token);
}

export function maskSecret(value: string | null | undefined): string {
  const token = String(value || '');
  if (token.length < 8) {
    return '****';
  }
  return `${token.slice(0, 4)}****${token.slice(-4)}`;
}
