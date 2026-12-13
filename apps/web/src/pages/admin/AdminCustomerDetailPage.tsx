import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  adjustAdminCustomerPoints,
  fetchAdminCustomer,
  fetchAdminCustomerLoyalty,
  setAdminCustomerStatus,
} from '../../api/admin';
import { ApiRequestError } from '../../api/client';
import { Pagination } from '../../components/Pagination';
import { StateBlock } from '../../components/StateBlock';
import {
  Badge,
  Button,
  Dialog,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type BadgeVariant,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { AdminCustomer, AdminCustomerDetail } from '../../types/admin';
import type { PageMeta } from '../../types/catalog';
import type { AdminCustomerLoyalty } from '../../types/loyalty';
import { formatVnd } from '../../utils/format';
import {
  formatDateTime,
  LOYALTY_KIND_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../utils/labels';

const STATUS_LABELS: Record<AdminCustomer['status'], string> = {
  active: 'Hoạt động',
  blocked: 'Đã khóa',
  inactive: 'Chưa kích hoạt',
};

const STATUS_BADGE_VARIANT: Record<AdminCustomer['status'], BadgeVariant> = {
  active: 'sage',
  blocked: 'sale',
  inactive: 'default',
};

export function AdminCustomerDetailPage() {
  const { id = '' } = useParams();
  const detail = useAsync<AdminCustomerDetail>(
    async () => (await fetchAdminCustomer(id)).data,
    [id],
  );
  const [loyaltyPage, setLoyaltyPage] = useState(1);
  const loyalty = useAsync<{ data: AdminCustomerLoyalty; meta: PageMeta }>(
    () => fetchAdminCustomerLoyalty(id, loyaltyPage),
    [id, loyaltyPage],
  );
  const [pointsInput, setPointsInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState(false);

  function openStatusDialog() {
    setStatusNote('');
    setDialogError(null);
    setStatusDialogOpen(true);
  }

  async function handleConfirmStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const customer = detail.data?.customer;
    if (!customer) return;
    const next = customer.status === 'blocked' ? 'active' : 'blocked';
    setDialogError(null);
    setBusy(true);
    try {
      await setAdminCustomerStatus(customer.id, next, statusNote.trim() || undefined);
      setStatusDialogOpen(false);
      setStatusNote('');
      detail.reload();
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : 'Thao tác thất bại');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const points = Number(pointsInput);
    if (!Number.isInteger(points) || points === 0) {
      setActionError('Số điểm điều chỉnh phải là số nguyên khác 0');
      return;
    }
    if (!reasonInput.trim()) {
      setActionError('Vui lòng nhập lý do điều chỉnh');
      return;
    }
    setActionError(null);
    setAdjusting(true);
    try {
      await adjustAdminCustomerPoints(id, { points, reason: reasonInput.trim() });
      setPointsInput('');
      setReasonInput('');
      loyalty.reload();
    } catch (error) {
      setActionError(error instanceof ApiRequestError ? error.message : 'Điều chỉnh thất bại');
    } finally {
      setAdjusting(false);
    }
  }

  if (detail.status === 'loading') {
    return <StateBlock title="Đang tải khách hàng…" />;
  }

  if (detail.status === 'error' || !detail.data) {
    const notFound =
      detail.error instanceof ApiRequestError &&
      (detail.error.status === 404 || detail.error.status === 400);
    return (
      <StateBlock
        title={notFound ? 'Không tìm thấy khách hàng' : 'Không tải được khách hàng'}
        description={notFound ? detail.error?.message : detail.error?.message}
        actionLabel={notFound ? undefined : 'Thử lại'}
        onAction={notFound ? undefined : detail.reload}
      />
    );
  }

  const { customer, orders } = detail.data;
  const nextActionIsBlock = customer.status !== 'blocked';

  return (
    <div className="flex flex-col gap-5">
      <nav className="flex items-center gap-2 text-sm text-text-muted" aria-label="Đường dẫn">
        <Link to="/admin/customers" className="text-forest hover:underline">
          Khách hàng
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-forest-deep font-medium">{customer.fullName}</span>
      </nav>

      <section className="rounded-[14px] border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-semibold text-forest-deep m-0">
                {customer.fullName}
              </h1>
              <Badge variant={STATUS_BADGE_VARIANT[customer.status]}>
                {STATUS_LABELS[customer.status]}
              </Badge>
            </div>
            <p className="text-sm text-text-muted m-0">
              {customer.email}
              {customer.phone ? ` · ${customer.phone}` : ''}
            </p>
            <p className="text-xs text-text-muted m-0">
              Đăng ký: {formatDateTime(customer.createdAt)}
              {customer.lastLoginAt
                ? ` · Đăng nhập gần nhất: ${formatDateTime(customer.lastLoginAt)}`
                : ' · Chưa đăng nhập'}
            </p>
          </div>
          <Button
            variant={customer.status === 'blocked' ? 'outline' : 'danger'}
            disabled={busy}
            onClick={openStatusDialog}
          >
            {customer.status === 'blocked' ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
          </Button>
        </div>
      </section>

      {actionError && !statusDialogOpen ? (
        <div
          className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-medium text-danger"
          role="alert"
        >
          {actionError}
        </div>
      ) : null}

      <section
        className="flex flex-col gap-4 rounded-[14px] border border-border bg-surface p-5"
        aria-labelledby="customer-loyalty-heading"
      >
        <h2
          id="customer-loyalty-heading"
          className="font-display text-lg font-semibold text-forest-deep m-0"
        >
          Điểm thưởng
        </h2>
        {loyalty.status === 'loading' ? (
          <StateBlock title="Đang tải điểm thưởng…" />
        ) : loyalty.status === 'error' || !loyalty.data ? (
          <StateBlock
            title="Không tải được điểm thưởng"
            description={loyalty.error?.message}
            actionLabel="Thử lại"
            onAction={loyalty.reload}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-[10px] border border-border bg-cream/60 p-4">
                <p className="text-xs uppercase tracking-wider text-text-muted m-0">Số dư điểm</p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-deep m-0">
                  {loyalty.data.data.summary.balance.toLocaleString('vi-VN')}
                </p>
              </div>
              <div className="rounded-[10px] border border-border bg-cream/60 p-4">
                <p className="text-xs uppercase tracking-wider text-text-muted m-0">
                  Hạng thành viên
                </p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-deep m-0">
                  {loyalty.data.data.summary.tier?.name ?? loyalty.data.data.summary.tierCode}
                </p>
              </div>
              <div className="rounded-[10px] border border-border bg-cream/60 p-4">
                <p className="text-xs uppercase tracking-wider text-text-muted m-0">
                  Điểm tích lũy
                </p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-deep m-0">
                  {loyalty.data.data.summary.lifetimeEarned.toLocaleString('vi-VN')}
                </p>
              </div>
            </div>

            <form
              className="flex flex-col gap-3 rounded-[10px] border border-border bg-ivory/50 p-4 sm:flex-row sm:items-end"
              onSubmit={handleAdjust}
            >
              <Input
                id="adjust-points"
                label="Điểm điều chỉnh (+/−)"
                type="number"
                step={1}
                value={pointsInput}
                onChange={(event) => setPointsInput(event.target.value)}
                required
                wrapperClassName="sm:w-44"
              />
              <Input
                id="adjust-reason"
                label="Lý do"
                value={reasonInput}
                maxLength={500}
                onChange={(event) => setReasonInput(event.target.value)}
                required
                wrapperClassName="flex-1"
              />
              <Button type="submit" variant="primary" disabled={adjusting}>
                {adjusting ? 'Đang lưu…' : 'Điều chỉnh điểm'}
              </Button>
            </form>

            {loyalty.data.data.items.length === 0 ? (
              <p className="text-sm text-text-muted m-0">Chưa có giao dịch điểm nào.</p>
            ) : (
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
                  {loyalty.data.data.items.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="text-text-muted">
                        {formatDateTime(entry.createdAt)}
                      </TableCell>
                      <TableCell>{LOYALTY_KIND_LABELS[entry.kind]}</TableCell>
                      <TableCell>
                        {entry.orderNo ? (
                          <Link
                            to={`/admin/orders/${entry.orderNo}`}
                            className="text-forest hover:underline"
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
            )}
            {loyalty.data.meta.totalPages > 1 ? (
              <Pagination meta={loyalty.data.meta} onPageChange={setLoyaltyPage} />
            ) : null}
          </>
        )}
      </section>

      <section
        className="flex flex-col gap-4 rounded-[14px] border border-border bg-surface p-5"
        aria-labelledby="customer-orders-heading"
      >
        <h2
          id="customer-orders-heading"
          className="font-display text-lg font-semibold text-forest-deep m-0"
        >
          Lịch sử đơn hàng ({orders.length})
        </h2>
        {orders.length === 0 ? (
          <p className="text-sm text-text-muted m-0">Khách hàng chưa có đơn hàng nào.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã đơn</TableHead>
                <TableHead>Ngày đặt</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Thanh toán</TableHead>
                <TableHead className="text-right">Tổng</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">
                    <Link
                      to={`/admin/orders/${order.orderNo}`}
                      className="text-forest hover:underline"
                    >
                      {order.orderNo}
                    </Link>
                  </TableCell>
                  <TableCell className="text-text-muted">
                    {formatDateTime(order.createdAt)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={order.orderStatus === 'cancelled' ? 'sale' : 'sage'}>
                      {ORDER_STATUS_LABELS[order.orderStatus]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={order.paymentStatus === 'paid' ? 'forest' : 'default'}>
                      {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {formatVnd(order.grandTotal)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <Dialog
        open={statusDialogOpen}
        onClose={() => {
          if (!busy) setStatusDialogOpen(false);
        }}
        title={nextActionIsBlock ? 'Khóa tài khoản khách hàng' : 'Mở khóa tài khoản khách hàng'}
        description={
          nextActionIsBlock
            ? `Khách hàng "${customer.fullName}" (${customer.email}) sẽ bị thu hồi mọi phiên đăng nhập ngay lập tức.`
            : `Khôi phục quyền đăng nhập cho "${customer.fullName}" (${customer.email}).`
        }
      >
        <form className="flex flex-col gap-4" onSubmit={handleConfirmStatus}>
          <Input
            label="Ghi chú kiểm toán"
            placeholder={
              nextActionIsBlock
                ? 'Ví dụ: Phát hiện gian lận đơn hàng…'
                : 'Ví dụ: Đã xác minh thông tin khách hàng…'
            }
            maxLength={500}
            value={statusNote}
            onChange={(event) => setStatusNote(event.target.value)}
            hint="Ghi chú sẽ được lưu vào nhật ký kiểm toán (AuditLog)."
          />
          {dialogError ? (
            <p className="text-xs font-medium text-danger m-0" role="alert">
              {dialogError}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setStatusDialogOpen(false)}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant={nextActionIsBlock ? 'danger' : 'primary'}
              disabled={busy}
            >
              {busy ? 'Đang xử lý…' : nextActionIsBlock ? 'Xác nhận khóa' : 'Xác nhận mở khóa'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
