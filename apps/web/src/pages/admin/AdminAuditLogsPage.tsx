import { useState, type FormEvent } from 'react';
import { fetchAdminAuditLogs } from '../../api/admin';
import { Pagination } from '../../components/Pagination';
import { StateBlock } from '../../components/StateBlock';
import {
  Badge,
  Button,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { AdminAuditLog } from '../../types/admin';
import type { PageMeta } from '../../types/catalog';
import { formatDateTime } from '../../utils/labels';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Quản trị',
  employee: 'Nhân viên',
  customer: 'Khách hàng',
};

const ENTITY_TYPE_SUGGESTIONS = [
  'site_setting',
  'product',
  'category',
  'brand',
  'order',
  'user',
  'review',
  'banner',
  'promotion',
  'coupon',
  'loyalty',
];

const ACTION_SUGGESTIONS = [
  'settings.update',
  'product.create',
  'product.update',
  'product.status_change',
  'product.delete',
  'order.create',
  'order.status_change',
  'order.payment_status_change',
  'customer.status_change',
  'staff.create',
  'staff.role_change',
  'staff.status_change',
  'review.status_change',
  'review.delete',
  'banner.create',
  'banner.update',
  'promotion.create',
  'coupon.create',
  'loyalty.points_adjustment',
];

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'string') {
    return value.trim() === '' ? '""' : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

interface FilterState {
  entityType: string;
  action: string;
  actorId: string;
}

const EMPTY_FILTERS: FilterState = {
  entityType: '',
  action: '',
  actorId: '',
};

/** Story 1.4 — read-only admin audit log viewer with filtering and pagination. */
export function AdminAuditLogsPage() {
  const [draft, setDraft] = useState<FilterState>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<FilterState>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);

  const logs = useAsync<{ items: AdminAuditLog[]; meta: PageMeta }>(
    () =>
      fetchAdminAuditLogs({
        page,
        limit: 20,
        entityType: applied.entityType,
        action: applied.action,
        actorId: applied.actorId,
      }),
    [page, applied.entityType, applied.action, applied.actorId],
  );

  const hasActiveFilter = Boolean(
    applied.entityType.trim() || applied.action.trim() || applied.actorId.trim(),
  );

  function handleApply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied({
      entityType: draft.entityType.trim(),
      action: draft.action.trim(),
      actorId: draft.actorId.trim(),
    });
    setPage(1);
  }

  function handleReset() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-forest-deep m-0 mb-1">
          Nhật ký kiểm toán
        </h1>
        <p className="text-sm text-text-muted m-0">
          Theo dõi lịch sử thao tác quản trị và thay đổi cấu hình hệ thống (chỉ đọc, mới nhất trước).
        </p>
      </div>

      <form
        className="grid grid-cols-1 gap-3 rounded-[14px] border border-border bg-surface p-4 shadow-xs md:grid-cols-4 md:items-end"
        onSubmit={handleApply}
        aria-label="Bộ lọc nhật ký kiểm toán"
      >
        <Input
          id="audit-filter-entity-type"
          label="Loại đối tượng (entityType)"
          type="text"
          list="audit-entity-type-list"
          placeholder="vd: site_setting, product"
          maxLength={60}
          value={draft.entityType}
          onChange={(event) => setDraft((prev) => ({ ...prev, entityType: event.target.value }))}
        />
        <datalist id="audit-entity-type-list">
          {ENTITY_TYPE_SUGGESTIONS.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>

        <Input
          id="audit-filter-action"
          label="Hành động (action)"
          type="text"
          list="audit-action-list"
          placeholder="vd: settings.update"
          maxLength={120}
          value={draft.action}
          onChange={(event) => setDraft((prev) => ({ ...prev, action: event.target.value }))}
        />
        <datalist id="audit-action-list">
          {ACTION_SUGGESTIONS.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>

        <Input
          id="audit-filter-actor-id"
          label="Mã người thao tác (actorId)"
          type="text"
          placeholder="ObjectId 24 ký tự"
          maxLength={40}
          value={draft.actorId}
          onChange={(event) => setDraft((prev) => ({ ...prev, actorId: event.target.value }))}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="md">
            Áp dụng
          </Button>
          <Button type="button" variant="outline" size="md" onClick={handleReset}>
            Xóa lọc
          </Button>
        </div>
      </form>

      {logs.status === 'loading' ? (
        <StateBlock title="Đang tải nhật ký kiểm toán…" />
      ) : logs.status === 'error' ? (
        <StateBlock
          title="Không tải được nhật ký kiểm toán"
          description={logs.error?.message}
          actionLabel="Thử lại"
          onAction={logs.reload}
        />
      ) : (logs.data?.items.length ?? 0) === 0 ? (
        <StateBlock
          title="Không có bản ghi kiểm toán"
          description={
            hasActiveFilter
              ? 'Không tìm thấy bản ghi kiểm toán nào khớp với bộ lọc hiện tại.'
              : 'Chưa có thao tác quản trị nào được ghi nhận.'
          }
          actionLabel={hasActiveFilter ? 'Xóa lọc' : undefined}
          onAction={hasActiveFilter ? handleReset : undefined}
        />
      ) : (
        <>
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>
              Hiển thị {logs.data!.items.length} / {logs.data!.meta.total} bản ghi
            </span>
            <span>
              Trang {logs.data!.meta.page} / {logs.data!.meta.totalPages}
            </span>
          </div>

          <Table aria-label="Bảng nhật ký kiểm toán">
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap">Thời gian</TableHead>
                <TableHead className="whitespace-nowrap">Người thao tác</TableHead>
                <TableHead className="whitespace-nowrap">Hành động</TableHead>
                <TableHead className="whitespace-nowrap">Đối tượng</TableHead>
                <TableHead>Thay đổi</TableHead>
                <TableHead>Ghi chú</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.data!.items.map((entry) => {
                const hasPrev = entry.previousValue !== null && entry.previousValue !== undefined;
                const hasNext = entry.nextValue !== null && entry.nextValue !== undefined;
                return (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap text-xs text-text-muted align-top">
                      {formatDateTime(entry.createdAt)}
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-forest-deep">
                            {entry.actor.label || 'Hệ thống'}
                          </span>
                          {entry.actor.role ? (
                            <Badge variant="sage">
                              {ROLE_LABELS[entry.actor.role] ?? entry.actor.role}
                            </Badge>
                          ) : null}
                        </div>
                        {entry.actor.userId ? (
                          <span className="font-mono text-[11px] text-text-muted">
                            {entry.actor.userId}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap align-top">
                      <Badge variant="default" className="font-mono">
                        {entry.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium text-forest-deep">{entry.entityType}</span>
                        <span className="font-mono text-[11px] text-text-muted break-all">
                          {entry.entityId}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="align-top max-w-md">
                      {!hasPrev && !hasNext ? (
                        <span className="text-text-muted">—</span>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {hasPrev ? (
                            <div>
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                                Trước
                              </span>
                              <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-[8px] border border-border bg-cream/70 p-2 font-mono text-xs text-forest-deep m-0">
                                {formatAuditValue(entry.previousValue)}
                              </pre>
                            </div>
                          ) : null}
                          {hasNext ? (
                            <div>
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-forest-dark">
                                Sau
                              </span>
                              <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-[8px] border border-border bg-sage-50/70 p-2 font-mono text-xs text-forest-deep m-0">
                                {formatAuditValue(entry.nextValue)}
                              </pre>
                            </div>
                          ) : null}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="align-top text-xs text-text-muted max-w-xs break-words">
                      {entry.note || '—'}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <Pagination meta={logs.data!.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
