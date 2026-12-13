import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiRequestError } from '../../api/client';
import type { staffReviewsApi } from '../../api/reviews';
import { useBusyRows } from '../../hooks/useBusyRows';
import { useAsync } from '../../hooks/useAsync';
import type { PageMeta } from '../../types/catalog';
import type { ReviewStatus, StaffReview } from '../../types/engagement';
import { formatRating } from '../../utils/format';
import { Pagination } from '../Pagination';
import { StateBlock } from '../StateBlock';
import {
  Badge,
  Button,
  Dialog,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
  type BadgeVariant,
} from '../ui';

type ReviewsApi = ReturnType<typeof staffReviewsApi>;

const STATUS_OPTIONS: Array<{ value: ReviewStatus | 'all'; label: string }> = [
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'approved', label: 'Đã duyệt' },
  { value: 'rejected', label: 'Bị từ chối' },
  { value: 'all', label: 'Tất cả' },
];

const STATUS_BADGE: Record<ReviewStatus, { variant: BadgeVariant; label: string }> = {
  pending: { variant: 'gold', label: 'Chờ duyệt' },
  approved: { variant: 'forest', label: 'Đã duyệt' },
  rejected: { variant: 'sale', label: 'Bị từ chối' },
};

/**
 * Story 6.2 — one moderation screen shared by `/employee/reviews` and
 * `/admin/reviews`, matching the StaffOrdersPage pattern (`UX-DR11`).
 */
export function StaffReviewsPage({ title, api }: { title: string; api: ReviewsApi }) {
  const { showToast } = useToast();
  const rows = useBusyRows();
  const [status, setStatus] = useState<ReviewStatus | 'all'>('pending');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<StaffReview | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StaffReview | null>(null);

  const dialogBusy = rows.busy.has(rejectTarget?.id ?? deleteTarget?.id ?? '');
  const reviews = useAsync<{ items: StaffReview[]; meta: PageMeta }>(
    () => api.fetchReviews({ status, page }),
    [status, page],
  );

  useEffect(() => {
    if (reviews.status === 'success' && reviews.data && reviews.data.items.length === 0 && page > 1) {
      setPage(Math.max(1, reviews.data.meta.totalPages));
    }
  }, [reviews.status, reviews.data, page]);

  async function run(id: string, action: () => Promise<unknown>, successMessage: string) {
    if (!rows.acquire(id)) return false;
    setActionError(null);
    try {
      await action();
      showToast(successMessage, 'success');
      reviews.reload();
      return true;
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : 'Thao tác thất bại';
      setActionError(message);
      showToast(message, 'error');
      return false;
    } finally {
      rows.release(id);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    const ok = await run(
      rejectTarget.id,
      () => api.setStatus(rejectTarget.id, 'rejected', rejectTarget.revision, rejectReason.trim() || undefined),
      'Đã từ chối đánh giá',
    );
    if (ok) {
      setRejectTarget(null);
      setRejectReason('');
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const ok = await run(
      deleteTarget.id,
      () => api.remove(deleteTarget.id),
      'Đã xóa đánh giá',
    );
    if (ok) {
      setDeleteTarget(null);
    }
  }

  return (
    <div className="page-container page admin-page">
      <div className="admin-page__header">
        <h1>{title}</h1>
      </div>

      <div className="staff-toolbar">
        <div className="form-field max-w-xs">
          <Select
            id="review-status-filter"
            label="Trạng thái"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as typeof status);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {actionError ? (
        <p className="error-text" role="alert">
          {actionError}
        </p>
      ) : null}

      {reviews.status === 'loading' ? (
        <StateBlock title="Đang tải đánh giá…" />
      ) : reviews.status === 'error' ? (
        <StateBlock
          title="Không tải được đánh giá"
          description={reviews.error?.message}
          actionLabel="Thử lại"
          onAction={reviews.reload}
        />
      ) : (reviews.data?.items.length ?? 0) === 0 ? (
        <StateBlock title="Không có đánh giá" description="Không có đánh giá nào ở trạng thái này." />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sản phẩm</TableHead>
                <TableHead>Khách hàng</TableHead>
                <TableHead>Sao</TableHead>
                <TableHead>Nội dung</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reviews.data!.items.map((review) => {
                const isBusy = rows.busy.has(review.id);
                const badge = STATUS_BADGE[review.status];
                return (
                  <TableRow key={review.id}>
                    <TableCell>
                      {review.product ? (
                        <Link
                          to={`/products/${review.product.slug}`}
                          className="font-medium text-forest hover:underline"
                        >
                          {review.product.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell>
                      {review.customer ? (
                        <div>
                          <div className="font-medium">{review.customer.fullName}</div>
                          <div className="text-xs text-text-muted">{review.customer.email}</div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-medium">
                      {formatRating(review.rating)} ★
                    </TableCell>
                    <TableCell className="max-w-xs break-words text-sm">
                      {review.comment || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        {review.status !== 'approved' ? (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={isBusy}
                            onClick={() =>
                              void run(
                                review.id,
                                () => api.setStatus(review.id, 'approved', review.revision),
                                'Đã duyệt đánh giá',
                              )
                            }
                          >
                            Duyệt
                          </Button>
                        ) : null}
                        {review.status !== 'rejected' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => {
                              setRejectTarget(review);
                              setRejectReason('');
                            }}
                          >
                            Từ chối
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(review)}
                        >
                          Xóa
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {reviews.data && reviews.data.meta.totalPages > 1 ? (
            <Pagination meta={reviews.data.meta} onPageChange={setPage} />
          ) : null}
        </>
      )}

      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => {
          if (!dialogBusy) {
            setRejectTarget(null);
            setRejectReason('');
          }
        }}
        title="Từ chối đánh giá"
        description={
          rejectTarget?.product
            ? `Đánh giá cho sản phẩm "${rejectTarget.product.name}" sẽ không hiển thị công khai.`
            : 'Đánh giá bị từ chối sẽ không hiển thị công khai.'
        }
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={dialogBusy}
              onClick={() => {
                setRejectTarget(null);
                setRejectReason('');
              }}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={dialogBusy}
              onClick={() => void handleConfirmReject()}
            >
              {dialogBusy ? 'Đang xử lý…' : 'Xác nhận từ chối'}
            </Button>
          </>
        }
      >
        <div className="form-field">
          <label htmlFor="reject-review-reason">Lý do từ chối (không bắt buộc)</label>
          <textarea
            id="reject-review-reason"
            rows={3}
            maxLength={500}
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            placeholder="Ví dụ: Nội dung không phù hợp hoặc chứa thông tin quảng cáo…"
          />
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!dialogBusy) setDeleteTarget(null);
        }}
        title="Xóa đánh giá"
        description="Bạn có chắc chắn muốn xóa vĩnh viễn đánh giá này? Thao tác này sẽ được ghi vào AuditLog."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={dialogBusy}
              onClick={() => setDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={dialogBusy}
              onClick={() => void handleConfirmDelete()}
            >
              {dialogBusy ? 'Đang xóa…' : 'Xóa vĩnh viễn'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-muted m-0">
          {deleteTarget?.comment
            ? `Nội dung: "${deleteTarget.comment}"`
            : 'Đánh giá không có nội dung văn bản.'}
        </p>
      </Dialog>
    </div>
  );
}
