import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchLoyaltyHistory, fetchLoyaltySummary } from '../api/loyalty';
import { Pagination } from '../components/Pagination';
import { StateBlock } from '../components/StateBlock';
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import type { PageMeta } from '../types/catalog';
import type { LoyaltyEntry, LoyaltySummary } from '../types/loyalty';
import { formatVnd } from '../utils/format';
import { formatDateTime, LOYALTY_KIND_LABELS } from '../utils/labels';

/** Epic 8 / Story 5.3 — customer loyalty: derived balance, current/next tier, ledger history. */
export function LoyaltyPage() {
  const [page, setPage] = useState(1);
  const summary = useAsync<LoyaltySummary>(async () => (await fetchLoyaltySummary()).data, []);
  const history = useAsync<{ items: LoyaltyEntry[]; meta: PageMeta }>(
    () => fetchLoyaltyHistory(page),
    [page],
  );

  if (summary.status === 'loading') {
    return (
      <div className="space-y-6">
        <h1 className="font-serif text-3xl text-forest-deep">Điểm thưởng</h1>
        <StateBlock title="Đang tải điểm thưởng…" />
      </div>
    );
  }

  if (summary.status === 'error' || !summary.data) {
    return (
      <div className="space-y-6">
        <h1 className="font-serif text-3xl text-forest-deep">Điểm thưởng</h1>
        <StateBlock
          title="Không tải được điểm thưởng"
          description={summary.error?.message}
          actionLabel="Thử lại"
          onAction={summary.reload}
        />
      </div>
    );
  }

  const data = summary.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl text-forest-deep">Điểm thưởng</h1>
        <Badge variant="gold">{data.tier?.name ?? data.tierCode}</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[14px] border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-text-muted">Số dư điểm</p>
          <p className="mt-1 font-serif text-2xl text-forest-deep">
            {data.balance.toLocaleString('vi-VN')}
          </p>
        </div>
        <div className="rounded-[14px] border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-text-muted">Hạng thành viên</p>
          <p className="mt-1 font-serif text-2xl text-forest-deep">
            {data.tier?.name ?? data.tierCode}
          </p>
          {data.tier ? (
            <p className="mt-1 text-xs text-text-muted">Hệ số tích điểm ×{data.tier.earnMultiplier}</p>
          ) : null}
        </div>
        <div className="rounded-[14px] border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-text-muted">Điểm tích lũy</p>
          <p className="mt-1 font-serif text-2xl text-forest-deep">
            {data.lifetimeEarned.toLocaleString('vi-VN')}
          </p>
        </div>
        <div className="rounded-[14px] border border-border bg-surface p-4">
          <p className="text-xs uppercase tracking-wider text-text-muted">Hạng tiếp theo</p>
          <p className="mt-1 font-serif text-2xl text-forest-deep">
            {data.nextTier ? data.nextTier.name : 'Tối đa'}
          </p>
          {data.nextTier ? (
            <p className="mt-1 text-xs text-text-muted">
              Còn {data.pointsToNextTier.toLocaleString('vi-VN')} điểm nữa lên {data.nextTier.name}
            </p>
          ) : null}
        </div>
      </div>

      {data.tier?.freeShippingThreshold === 0 ? (
        <p className="text-sm text-text-muted">
          Hạng {data.tier.name}: miễn phí vận chuyển mọi đơn hàng.
        </p>
      ) : data.tier?.freeShippingThreshold != null ? (
        <p className="text-sm text-text-muted">
          Hạng {data.tier.name}: miễn phí vận chuyển cho đơn từ{' '}
          {formatVnd(data.tier.freeShippingThreshold)}.
        </p>
      ) : null}

      <section
        className="space-y-4 rounded-[14px] border border-border bg-surface p-5"
        aria-labelledby="loyalty-history-heading"
      >
        <h2 id="loyalty-history-heading" className="font-serif text-xl text-forest-deep">
          Lịch sử điểm
        </h2>
        {history.status === 'loading' ? (
          <StateBlock title="Đang tải lịch sử…" />
        ) : history.status === 'error' ? (
          <StateBlock
            title="Không tải được lịch sử điểm"
            description={history.error?.message}
            actionLabel="Thử lại"
            onAction={history.reload}
          />
        ) : (history.data?.items.length ?? 0) === 0 ? (
          <p className="text-sm text-text-muted">
            Chưa có giao dịch điểm nào. Điểm được tích khi đơn hàng giao thành công.
          </p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Thời gian</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead>Đơn hàng</TableHead>
                  <TableHead>Điểm</TableHead>
                  <TableHead>Số dư sau</TableHead>
                  <TableHead>Ghi chú</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.data!.items.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="text-text-muted">
                      {formatDateTime(entry.createdAt)}
                    </TableCell>
                    <TableCell>{LOYALTY_KIND_LABELS[entry.kind]}</TableCell>
                    <TableCell>
                      {entry.orderNo ? (
                        <Link
                          to={`/orders/${entry.orderNo}`}
                          className="font-medium text-forest underline-offset-2 hover:underline"
                        >
                          {entry.orderNo}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      {entry.delta > 0
                        ? `+${entry.delta.toLocaleString('vi-VN')}`
                        : entry.delta.toLocaleString('vi-VN')}
                    </TableCell>
                    <TableCell>{entry.balanceAfter.toLocaleString('vi-VN')}</TableCell>
                    <TableCell className="text-text-muted">{entry.reason || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {history.data && history.data.meta.totalPages > 1 ? (
              <Pagination meta={history.data.meta} onPageChange={setPage} />
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
