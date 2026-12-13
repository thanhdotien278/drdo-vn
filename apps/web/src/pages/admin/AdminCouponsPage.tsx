import { useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../api/client';
import {
  createAdminCoupon,
  deleteAdminCoupon,
  fetchAdminCoupons,
  fetchAdminPromotions,
  fetchCouponRedemptions,
  updateAdminCoupon,
  type AdminStatusFilter,
} from '../../api/promotions';
import { Pagination } from '../../components/Pagination';
import { StateBlock } from '../../components/StateBlock';
import {
  Badge,
  Button,
  Dialog,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from '../../components/ui';
import { usePageRecovery } from '../../hooks/usePageRecovery';
import { useAsync } from '../../hooks/useAsync';
import type { PageMeta } from '../../types/catalog';
import type { AdminCoupon, AdminPromotion, CouponRedemption } from '../../types/promotion';
import { formatVnd } from '../../utils/format';
import { formatDateTime } from '../../utils/labels';

const STATUS_OPTIONS: Array<{ value: AdminStatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang bật' },
  { value: 'inactive', label: 'Đang tắt' },
  { value: 'deleted', label: 'Đã xóa' },
];

async function fetchAllAdminPromotions(): Promise<AdminPromotion[]> {
  const items: AdminPromotion[] = [];
  let page = 1;
  while (page <= 20) {
    const res = await fetchAdminPromotions({ status: 'all', page, limit: 48 });
    items.push(...res.items);
    if (!res.meta.hasNextPage) break;
    page += 1;
  }
  return items;
}

interface CouponFormState {
  code: string;
  promotionId: string;
  usageLimitTotal: string;
  usageLimitPerCustomer: string;
  isActive: boolean;
}

const EMPTY_FORM: CouponFormState = {
  code: '',
  promotionId: '',
  usageLimitTotal: '',
  usageLimitPerCustomer: '',
  isActive: true,
};

function fromCoupon(coupon: AdminCoupon): CouponFormState {
  return {
    code: coupon.code,
    promotionId: coupon.promotionId,
    usageLimitTotal: coupon.usageLimitTotal != null ? String(coupon.usageLimitTotal) : '',
    usageLimitPerCustomer:
      coupon.usageLimitPerCustomer != null ? String(coupon.usageLimitPerCustomer) : '',
    isActive: coupon.isActive,
  };
}

const limitOrNull = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw));

export function AdminCouponsPage() {
  const { showToast } = useToast();
  const [status, setStatus] = useState<AdminStatusFilter>('all');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminCoupon | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<CouponFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<AdminCoupon | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState<AdminCoupon | null>(null);
  const [deleting, setDeleting] = useState(false);

  const coupons = useAsync<{ items: AdminCoupon[]; meta: PageMeta }>(
    () => fetchAdminCoupons({ status, page }),
    [status, page],
  );
  usePageRecovery(coupons, page, setPage);
  // Load both active and inactive non-deleted promotions so admins can stage coupons ahead of launch.
  const promotions = useAsync<AdminPromotion[]>(fetchAllAdminPromotions, []);
  const redemptions = useAsync<{ items: CouponRedemption[]; meta: PageMeta } | null>(
    async () => (historyFor ? fetchCouponRedemptions(historyFor.id, historyPage) : null),
    [historyFor?.id, historyPage],
  );

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(coupon: AdminCoupon) {
    setEditing(coupon);
    setForm(fromCoupon(coupon));
    setFormError(null);
    setFormOpen(true);
  }

  function openHistory(coupon: AdminCoupon) {
    setHistoryFor(coupon);
    setHistoryPage(1);
  }

  async function handleToggleActive(coupon: AdminCoupon) {
    setActionError(null);
    setTogglingId(coupon.id);
    try {
      await updateAdminCoupon(coupon.id, { isActive: !coupon.isActive });
      showToast(coupon.isActive ? 'Đã tắt mã giảm giá.' : 'Đã bật mã giảm giá.', 'success');
      coupons.reload();
    } catch (error) {
      const msg = error instanceof ApiRequestError ? error.message : 'Thao tác thất bại';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const fields = {
      code: form.code.trim(),
      promotionId: form.promotionId,
      usageLimitTotal: limitOrNull(form.usageLimitTotal),
      usageLimitPerCustomer: limitOrNull(form.usageLimitPerCustomer),
      isActive: form.isActive,
    };

    try {
      setSubmitting(true);
      if (editing) {
        await updateAdminCoupon(editing.id, fields);
        showToast('Đã cập nhật mã giảm giá.', 'success');
      } else {
        await createAdminCoupon(fields);
        showToast('Đã tạo mã giảm giá.', 'success');
      }
      setFormOpen(false);
      setEditing(null);
      coupons.reload();
    } catch (error) {
      setFormError(error instanceof ApiRequestError ? error.message : 'Lưu mã thất bại');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteAdminCoupon(confirmDelete.id);
      showToast(`Đã xóa mã "${confirmDelete.code}".`, 'success');
      setConfirmDelete(null);
      coupons.reload();
    } catch (error) {
      const msg = error instanceof ApiRequestError ? error.message : 'Xóa mã thất bại';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-forest-deep m-0">
            Mã giảm giá
          </h1>
          <p className="mt-1 text-sm text-text-muted m-0">
            Phát hành mã coupon gắn với chương trình khuyến mãi và theo dõi lượt sử dụng.
          </p>
        </div>
        <Button onClick={openCreate}>Thêm mã</Button>
      </div>

      <div className="flex flex-wrap items-end gap-4 rounded-[14px] border border-border bg-surface p-4">
        <Select
          id="coupon-status-filter"
          label="Trạng thái"
          wrapperClassName="w-48"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as AdminStatusFilter);
            setPage(1);
          }}
        />
      </div>

      {actionError ? (
        <div
          role="alert"
          className="rounded-[12px] border border-danger bg-surface px-4 py-3 text-sm font-medium text-danger"
        >
          {actionError}
        </div>
      ) : null}

      {coupons.status === 'loading' ? (
        <StateBlock title="Đang tải mã giảm giá…" />
      ) : coupons.status === 'error' ? (
        <StateBlock
          title="Không tải được mã giảm giá"
          description={coupons.error?.message}
          actionLabel="Thử lại"
          onAction={coupons.reload}
        />
      ) : (coupons.data?.items.length ?? 0) === 0 ? (
        <StateBlock title="Chưa có mã" description="Tạo mã giảm giá gắn vào một chương trình." />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã</TableHead>
                <TableHead>Chương trình</TableHead>
                <TableHead>Giới hạn</TableHead>
                <TableHead>Đã dùng</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {coupons.data!.items.map((coupon) => (
                <TableRow key={coupon.id}>
                  <TableCell>
                    <strong className="font-mono text-forest-deep">{coupon.code}</strong>
                  </TableCell>
                  <TableCell className="text-text-muted">{coupon.promotionName || '—'}</TableCell>
                  <TableCell className="text-text-muted">
                    {coupon.usageLimitTotal != null ? `Tổng ${coupon.usageLimitTotal}` : '∞'}
                    {' · '}
                    {coupon.usageLimitPerCustomer != null
                      ? `${coupon.usageLimitPerCustomer}/khách`
                      : '∞/khách'}
                  </TableCell>
                  <TableCell>{coupon.usageCount}</TableCell>
                  <TableCell>
                    {coupon.isDeleted ? (
                      <Badge variant="sale">Đã xóa</Badge>
                    ) : coupon.isActive ? (
                      <Badge variant="sage">Đang bật</Badge>
                    ) : (
                      <Badge variant="gold">Đang tắt</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="ghost" size="sm" onClick={() => openHistory(coupon)}>
                        Lượt dùng
                      </Button>
                      {!coupon.isDeleted ? (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => openEdit(coupon)}>
                            Sửa
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={togglingId === coupon.id}
                            onClick={() => void handleToggleActive(coupon)}
                          >
                            {coupon.isActive ? 'Tắt' : 'Bật'}
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => setConfirmDelete(coupon)}
                          >
                            Xóa
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {coupons.data && coupons.data.meta.totalPages > 1 ? (
            <Pagination meta={coupons.data.meta} onPageChange={setPage} />
          ) : null}
        </>
      )}

      <Dialog
        open={formOpen}
        onClose={() => {
          if (!submitting) {
            setFormOpen(false);
            setEditing(null);
          }
        }}
        title={editing ? 'Sửa mã giảm giá' : 'Thêm mã giảm giá'}
        maxWidthClassName="max-w-lg"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-[10px] border border-danger bg-surface px-3.5 py-2.5 text-sm font-medium text-danger"
            >
              {formError}
            </div>
          ) : null}

          <Input
            id="coupon-code"
            label="Mã"
            required
            maxLength={50}
            placeholder="VD: SUMMER20"
            value={form.code}
            onChange={(event) => setForm({ ...form, code: event.target.value })}
          />

          <div className="space-y-1">
            <Select
              id="coupon-promotion"
              label="Chương trình"
              required
              value={form.promotionId}
              onChange={(event) => setForm({ ...form, promotionId: event.target.value })}
            >
              <option value="" disabled>
                Chọn chương trình
              </option>
              {(promotions.data ?? []).map((promotion) => (
                <option key={promotion.id} value={promotion.id}>
                  {promotion.name}
                  {promotion.isActive ? '' : ' (Đang tắt)'}
                </option>
              ))}
              {editing &&
              form.promotionId &&
              !(promotions.data ?? []).some((promo) => promo.id === form.promotionId) ? (
                <option value={form.promotionId}>{editing.promotionName || 'Hiện tại'}</option>
              ) : null}
            </Select>
            {promotions.status === 'error' ? (
              <p className="text-xs text-danger m-0">
                Không tải được danh sách chương trình.{' '}
                <button type="button" className="underline" onClick={promotions.reload}>
                  Thử lại
                </button>
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="coupon-total-limit"
              label="Giới hạn tổng lượt dùng"
              hint="Trống = không giới hạn"
              type="number"
              min={1}
              value={form.usageLimitTotal}
              onChange={(event) => setForm({ ...form, usageLimitTotal: event.target.value })}
            />
            <Input
              id="coupon-customer-limit"
              label="Giới hạn mỗi khách"
              hint="Trống = không giới hạn"
              type="number"
              min={1}
              value={form.usageLimitPerCustomer}
              onChange={(event) =>
                setForm({ ...form, usageLimitPerCustomer: event.target.value })
              }
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-forest-deep">
            <input
              id="coupon-active"
              type="checkbox"
              className="accent-forest"
              checked={form.isActive}
              onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
            />
            Đang bật mã giảm giá
          </label>

          <div className="flex flex-wrap justify-end gap-2.5 border-t border-border pt-4">
            <Button
              variant="outline"
              onClick={() => {
                setFormOpen(false);
                setEditing(null);
              }}
              disabled={submitting}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Đang lưu…' : 'Lưu mã'}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={confirmDelete !== null}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title="Xóa mã giảm giá"
        description={
          confirmDelete
            ? `Bạn có chắc muốn xóa mã "${confirmDelete.code}"? Mã sẽ được giải phóng để dùng lại.`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmDelete(null)} disabled={deleting}>
              Hủy
            </Button>
            <Button variant="danger" onClick={() => void handleConfirmDelete()} disabled={deleting}>
              {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm text-text-muted">
          Các đơn hàng cũ đã sử dụng mã này vẫn giữ nguyên lịch sử đối chiếu.
        </p>
      </Dialog>

      <Dialog
        open={historyFor !== null}
        onClose={() => setHistoryFor(null)}
        title={historyFor ? `Lượt dùng mã ${historyFor.code}` : 'Lượt dùng mã'}
        maxWidthClassName="max-w-2xl"
        footer={
          <Button variant="outline" onClick={() => setHistoryFor(null)}>
            Đóng
          </Button>
        }
      >
        {redemptions.status === 'loading' ? (
          <StateBlock title="Đang tải lượt dùng…" />
        ) : redemptions.status === 'error' ? (
          <StateBlock
            title="Không tải được lượt dùng"
            description={redemptions.error?.message}
            actionLabel="Thử lại"
            onAction={redemptions.reload}
          />
        ) : (redemptions.data?.items.length ?? 0) === 0 ? (
          <p className="m-0 text-sm text-text-muted">Chưa có lượt dùng nào.</p>
        ) : (
          <div className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Đơn hàng</TableHead>
                  <TableHead>Số tiền giảm</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Thời gian</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {redemptions.data!.items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-forest-deep">{row.orderNo}</TableCell>
                    <TableCell>{formatVnd(row.discountAmount)}</TableCell>
                    <TableCell>
                      {row.status === 'applied' ? (
                        <Badge variant="sage">Đã áp dụng</Badge>
                      ) : (
                        <Badge variant="sale">Đã giải phóng</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-text-muted">
                      {formatDateTime(row.createdAt)}
                      {row.releasedAt ? ` → ${formatDateTime(row.releasedAt)}` : ''}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {redemptions.data && redemptions.data.meta.totalPages > 1 ? (
              <Pagination meta={redemptions.data.meta} onPageChange={setHistoryPage} />
            ) : null}
          </div>
        )}
      </Dialog>
    </div>
  );
}
