import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { useSWRMock } = vi.hoisted(() => ({
  useSWRMock: vi.fn(),
}));

vi.mock('swr', () => ({
  default: useSWRMock,
}));

import { ContaMarketingAdsSection } from './ContaMarketingAdsSection';

describe('ContaMarketingAdsSection', () => {
  beforeEach(() => {
    useSWRMock.mockImplementation((key: string | null) => {
      if (key === '/ads-connector/access') {
        return { data: { enabled: false }, isLoading: false, error: null };
      }
      return { data: null, isLoading: false, error: null };
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('hides Marketing ads cards when the workspace is outside the MVP allowlist', () => {
    const { container } = render(<ContaMarketingAdsSection router={{ push: vi.fn() }} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('Marketing')).toBeNull();
  });

  it('shows Meta Ads and Google Ads cards for the allowlisted tester', () => {
    useSWRMock.mockImplementation((key: string | null) => {
      if (key === '/ads-connector/access') {
        return { data: { enabled: true }, isLoading: false, error: null };
      }
      if (key === '/ads-connector/status') {
        return {
          data: {
            enabled: true,
            platforms: {
              meta: { connected: false, status: 'disconnected', accounts: [] },
              google: {
                connected: true,
                status: 'connected',
                accounts: [{ accountId: '123', accountName: 'Conta Google' }],
              },
            },
          },
          isLoading: false,
          error: null,
        };
      }
      return { data: null, isLoading: false, error: null };
    });
    const push = vi.fn();

    render(<ContaMarketingAdsSection router={{ push }} />);

    expect(screen.getByText('Marketing')).toBeTruthy();
    expect(screen.getByText('Meta Ads')).toBeTruthy();
    expect(screen.getAllByText('Google Ads').length).toBeGreaterThan(0);
    expect(screen.getByTitle('Meta')).toBeTruthy();
    expect(screen.getByTitle('Google Ads')).toBeTruthy();
    expect(screen.getByText('Conta Google')).toBeTruthy();

    screen.getByRole('button', { name: 'Conectar Meta Ads' }).click();
    expect(push).toHaveBeenCalledWith('/anuncios/conexoes?platform=meta');

    screen.getByRole('button', { name: 'Configurar Google Ads' }).click();
    expect(push).toHaveBeenCalledWith('/anuncios/conexoes?platform=google');
  });
});
