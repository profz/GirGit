import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConverterCard } from '@/components/ConverterCard';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ConverterCard UI', () => {
  it('switches between Encrypt files and Decrypt video tabs', () => {
    renderWithQuery(<ConverterCard />);
    expect(screen.getByText('Drop your files here')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Decrypt video/i }));
    expect(screen.getByText('Drop your GirGit video here')).toBeInTheDocument();
  });

  it('validates short passwords (< 8 characters)', () => {
    renderWithQuery(<ConverterCard />);
    const input = screen.getByLabelText(/Set a password/i);
    fireEvent.change(input, { target: { value: 'short' } });
    expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument();
  });

  it('submits encode job, polls status to completed, and verifies SHA-256', async () => {
    const originalContent = new TextEncoder().encode('roundtrip-payload-check');
    const file = new File([originalContent], 'payload.txt', { type: 'text/plain' });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/encode') {
        return new Response(
          JSON.stringify({
            job: {
              id: 'job-rt-1',
              status: 'pending',
              file_name: 'payload.txt',
              file_size: originalContent.length,
              created_at: '2026-11-29T00:00:00Z',
            },
          }),
          { status: 202 },
        );
      }
      if (url === '/api/jobs/job-rt-1') {
        return new Response(
          JSON.stringify({
            job: {
              id: 'job-rt-1',
              status: 'completed',
              file_name: 'payload.txt',
              file_size: originalContent.length,
              created_at: '2026-11-29T00:00:00Z',
            },
          }),
          { status: 200 },
        );
      }
      if (url === '/api/jobs/job-rt-1/download') {
        return new Response(originalContent, {
          status: 200,
          headers: {
            'content-type': 'application/octet-stream',
            'content-disposition': 'attachment; filename="payload.txt"',
          },
        });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<ConverterCard />);

    const fileInput = screen.getByLabelText(/Upload file to encode/i);
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('payload.txt')).toBeInTheDocument();
    });

    const submitBtn = screen.getByRole('button', { name: /Encrypt & create video/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('job-rt-1')).toBeInTheDocument();
      expect(screen.getByText('completed')).toBeInTheDocument();
    });

    const verifyBtn = screen.getByRole('button', { name: /Verify SHA-256/i });
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(screen.getByText(/SHA-256 verified! Exact byte-for-byte match/i)).toBeInTheDocument();
    });
  });
});
