import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { fetchAdminCustomers, setAdminCustomerStatus } from '../../api/admin';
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
  type BadgeVariant,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { AdminCustomer } from '../../types/admin';
import type { PageMeta } from '../../types/catalog';
import { formatDateTime } from '../../utils/labels';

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

const STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Hoạt động' },
  { value: 'blocked', label: 'Đã khóa' },
  { value: 'inactive', label: 'Chưa kích hoạt' },
];

export function AdminCustomersPage() {
  const [q, setQ] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<'' | AdminCustomer['status']>('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [targetCustomer, setTargetCustomer] = useState<AdminCustomer | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const customers = useAsync<{ items: AdminCustomer[]; meta: PageMeta }>(
    () => fetchAdminCustomers({ q: keyword, status, page }),
    [keyword, status, page],
  );

  const hasActiveFilter = Boolean(keyword || status);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setKeyword(q.trim());
    setPage(1);
  }

  function handleResetFilters() {
    setQ('');
    setKeyword('');
    setStatus('');
    setPage(1);
  }

  function openStatusDialog(customer: AdminCustomer) {
    setTargetCustomer(customer);
    setStatusNote('');
    setActionError(null);
  }

  async function handleConfirmStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!targetCustomer) return;
    const next = targetCustomer.status === 'blocked' ? 'active' : 'blocked';
    setActionError(null);
    setSavingStatus(true);
    try {
      await setAdminCustomerStatus(targetCustomer.id, next, statusNote.trim() || undefined);
      setTargetCustomer(null);
      setStatusNote('');
      customers.reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Thao tác thất bại');
    } finally {
      setSavingStatus(false);
    }
  }

  const nextActionIsBlock = targetCustomer?.status !== 'blocked';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold text-forest-deep m-0">Khách hàng</h1>
          <p className="mt-1 text-sm text-text-muted m-0">
            Tra cứu hồ sơ, lịch sử đơn hàng và khóa hoặc mở khóa tài khoản khách hàng.
          </p>
        </div>
        {customers.data ? (
          <span className="text-sm text-text-muted">
            Tổng {customers.data.meta.total.toLocaleString('vi-VN')} khách hàng
          </span>
        ) : null}
      </div>

      <section className="rounded-[14px] border border-border bg-surface p-4">
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          role="search"
          onSubmit={handleSearch}
        >
          <Input
            label="Tìm kiếm"
            type="search"
            placeholder="Tìm theo tên, email, SĐT…"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            aria-label="Tìm khách hàng"
            wrapperClassName="flex-1"
          />
          <Select
            label="Trạng thái"
            id="customer-status-filter"
            value={status}
            options={STATUS_OPTIONS}
            wrapperClassName="sm:w-52"
            onChange={(event) => {
              setStatus(event.target.value as typeof status);
              setPage(1);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary">
              Tìm kiếm
            </Button>
            {hasActiveFilter ? (
              <Button type="button" variant="outline" onClick={handleResetFilters}>
                Xóa lọc
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      {actionError && !targetCustomer ? (
        <div
          className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-medium text-danger"
          role="alert"
        >
          {actionError}
        </div>
      ) : null}

      {customers.status === 'loading' ? (
        <StateBlock title="Đang tải khách hàng…" />
      ) : customers.status === 'error' ? (
        <StateBlock
          title="Không tải được khách hàng"
          description={customers.error?.message}
          actionLabel="Thử lại"
          onAction={customers.reload}
        />
      ) : (customers.data?.items.length ?? 0) === 0 ? (
        <StateBlock
          title="Không có khách hàng"
          description={
            hasActiveFilter
              ? 'Không tìm thấy khách hàng phù hợp với bộ lọc hiện tại.'
              : 'Chưa có khách hàng nào đăng ký.'
          }
          actionLabel={hasActiveFilter ? 'Xóa bộ lọc' : undefined}
          onAction={hasActiveFilter ? handleResetFilters : undefined}
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Khách hàng</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>SĐT</TableHead>
                <TableHead>Số đơn</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Đăng ký</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.data!.items.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell className="font-medium">
                    <Link
                      to={`/admin/customers/${customer.id}`}
                      className="text-forest hover:text-forest-dark hover:underline"
                    >
                      {customer.fullName}
                    </Link>
                  </TableCell>
                  <TableCell className="text-text-muted">{customer.email}</TableCell>
                  <TableCell>{customer.phone || '—'}</TableCell>
                  <TableCell>{(customer.orderCount ?? 0).toLocaleString('vi-VN')}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE_VARIANT[customer.status]}>
                      {STATUS_LABELS[customer.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-text-muted">{formatDateTime(customer.createdAt)}</TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <Link
                        to={`/admin/customers/${customer.id}`}
                        className="text-xs font-semibold text-forest hover:underline"
                      >
                        Chi tiết
                      </Link>
                      <Button
                        size="sm"
                        variant={customer.status === 'blocked' ? 'outline' : 'danger'}
                        onClick={() => openStatusDialog(customer)}
                      >
                        {customer.status === 'blocked' ? 'Mở khóa' : 'Khóa'}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {customers.data && customers.data.meta.totalPages > 1 ? (
            <Pagination meta={customers.data.meta} onPageChange={setPage} />
          ) : null}
        </>
      )}

      <Dialog
        open={Boolean(targetCustomer)}
        onClose={() => {
          if (!savingStatus) setTargetCustomer(null);
        }}
        title={nextActionIsBlock ? 'Khóa tài khoản khách hàng' : 'Mở khóa tài khoản khách hàng'}
        description={
          targetCustomer
            ? nextActionIsBlock
              ? `Khách hàng "${targetCustomer.fullName}" (${targetCustomer.email}) sẽ bị thu hồi mọi phiên đăng nhập ngay lập tức.`
              : `Khôi phục quyền đăng nhập cho "${targetCustomer.fullName}" (${targetCustomer.email}).`
            : undefined
        }
      >
        <form id="customer-status-form" className="flex flex-col gap-4" onSubmit={handleConfirmStatus}>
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
          {actionError ? (
            <p className="text-xs font-medium text-danger m-0" role="alert">
              {actionError}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={savingStatus}
              onClick={() => setTargetCustomer(null)}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant={nextActionIsBlock ? 'danger' : 'primary'}
              disabled={savingStatus}
            >
              {savingStatus
                ? 'Đang xử lý…'
                : nextActionIsBlock
                  ? 'Xác nhận khóa'
                  : 'Xác nhận mở khóa'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
