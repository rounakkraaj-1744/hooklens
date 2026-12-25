import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { api } from './services/api';

vi.mock('./services/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  getData: (p: Promise<{ data: { data: unknown } }>) => p.then((r) => r.data.data),
}));

function renderApp(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('dashboard', () => {
  it('renders live empty dashboard data from the API', async () => {
    vi.mocked(api.get).mockImplementation(async (path) =>
      path === '/dashboard'
        ? ({
            data: {
              data: { projects: 0, endpoints: 0, events: 0, success: 0, failed: 0, recent: [] },
            },
          } as never)
        : ({ data: { data: [] } } as never),
    );

    renderApp();

    expect(await screen.findByText('Your webhooks, in focus.')).toBeInTheDocument();
    expect(screen.getByText('No webhook events yet')).toBeInTheDocument();
  });

  it('opens the project creation form when the user chooses Create project', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { data: [] } } as never);

    const user = userEvent.setup();
    renderApp('/projects');

    await user.click((await screen.findAllByRole('button', { name: /create project/i }))[0]!);

    expect(screen.getByRole('heading', { name: 'Create a project' })).toBeInTheDocument();
    expect(screen.getByLabelText('Project name')).toBeInTheDocument();
  });
});
