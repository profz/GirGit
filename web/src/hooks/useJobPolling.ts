'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchHealth, fetchJobStatus } from '@/lib/api';
import { isTerminalStatus, Job } from '@/app/types';

export function useHealthCheck() {
  return useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 15_000,
    retry: 1,
  });
}

export function useJobPolling(jobId: string | null) {
  return useQuery<Job>({
    queryKey: ['job', jobId],
    queryFn: () => fetchJobStatus(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data && isTerminalStatus(data.status)) {
        return false;
      }
      return 1000;
    },
  });
}
