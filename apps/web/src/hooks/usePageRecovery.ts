import { useEffect } from 'react';
import type { AsyncState } from './useAsync';

export function usePageRecovery(
  { status, data }: AsyncState<{ items: unknown[]; meta: { totalPages: number } }>,
  page: number,
  setPage: (page: number) => void,
) {
  useEffect(() => {
    if (status === 'success' && data?.items.length === 0 && page > 1) {
      setPage(Math.max(1, data.meta.totalPages));
    }
  }, [status, data, page, setPage]);
}
