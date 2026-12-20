import { kloelT } from '@/lib/i18n/t';

export function MetaAdsLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <title>{kloelT('Meta')}</title>
      <path
        fill="currentColor"
        d="M16.7 6.2c-1.5 0-2.7.8-3.6 2.1L12 10.1l-1.1-1.8C10 7 8.8 6.2 7.3 6.2 4.9 6.2 3 8.3 3 11.1c0 2.9 1.9 5.1 4.4 5.1 1.5 0 2.7-.8 3.6-2.2L12 12.3l1.1 1.7c.9 1.4 2.1 2.2 3.6 2.2 2.5 0 4.3-2.2 4.3-5.1 0-2.8-1.8-4.9-4.3-4.9zm-9.2 8.1c-1.4 0-2.4-1.3-2.4-3.2s1-3.1 2.3-3.1c.8 0 1.5.5 2.2 1.6l1.3 2.1-.8 1.3c-.7 1-1.5 1.3-2.6 1.3zm9.2 0c-1.1 0-1.9-.4-2.6-1.4l-.8-1.2 1.3-2.1c.7-1.1 1.4-1.6 2.2-1.6 1.3 0 2.3 1.2 2.3 3.1s-1 3.2-2.4 3.2z"
      />
    </svg>
  );
}

export function GoogleAdsLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <title>{kloelT('Google Ads')}</title>
      <path
        fill="currentColor"
        d="M3.2 18.4 10.1 4.6c.5-1 1.9-1 2.4 0l1.3 2.6-6.4 12.8H4.3c-.9 0-1.5-.8-1.1-1.6z"
      />
      <path fill="currentColor" d="M14.6 8.4 20.8 20c.4.8-.2 1.6-1.1 1.6h-3.2L12.2 13l2.4-4.6z" />
      <circle cx="6.2" cy="18.6" r="2.2" fill="currentColor" />
    </svg>
  );
}
