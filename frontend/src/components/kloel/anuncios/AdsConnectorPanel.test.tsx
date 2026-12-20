import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdsConnectorPanel } from './AdsConnectorPanel';

const apiFetchMock = vi.fn();

vi.mock('@/lib/api', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('platform=meta'),
}));

describe('AdsConnectorPanel', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
  });

  it('hides the connector when the workspace is outside the MVP allowlist', async () => {
    apiFetchMock.mockResolvedValue({ data: { enabled: false }, status: 200 });
    const { container } = render(<AdsConnectorPanel />);
    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith('/ads-connector/access');
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('shows Meta Ads and Google Ads connection cards for the allowlisted tester', async () => {
    apiFetchMock.mockImplementation(async (endpoint: string) => {
      if (endpoint === '/ads-connector/access') {
        return { data: { enabled: true }, status: 200 };
      }
      return {
        data: {
          enabled: true,
          maxDailyBudgetCents: 10000,
          platforms: {
            meta: {
              connected: false,
              status: 'disconnected',
              accounts: [],
              clientConfigured: true,
              testModeAvailable: true,
            },
            google: {
              connected: false,
              status: 'disconnected',
              accounts: [],
              clientConfigured: true,
              testModeAvailable: true,
            },
          },
        },
        status: 200,
      };
    });

    render(<AdsConnectorPanel />);
    expect(await screen.findByText('Meta Ads')).toBeInTheDocument();
    expect(screen.getByText('Google Ads')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Conectar token de teste' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Conectar conta de teste' })).toBeInTheDocument();
  });
});
