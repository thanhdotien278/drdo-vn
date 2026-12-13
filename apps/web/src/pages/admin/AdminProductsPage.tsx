import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  deleteAdminProduct,
  fetchAdminProducts,
  updateAdminProduct,
  type AdminProductQuery,
} from '../../api/admin';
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
  buttonClasses,
} from '../../components/ui';
import { useBusyRows } from '../../hooks/useBusyRows';
import { usePageRecovery } from '../../hooks/usePageRecovery';
import { useAsync } from '../../hooks/useAsync';
import type { AdminProduct } from '../../types/admin';
import type { PageMeta } from '../../types/catalog';
import { formatVnd } from '../../utils/format';

const STATUS_OPTIONS: Array<{ value: NonNullable<AdminProductQuery['status']>; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang bán' },
  { value: 'inactive', label: 'Ngừng bán' },
  { value: 'deleted', label: 'Đã xóa' },
];

export function AdminProductsPage() {
  const rows = useBusyRows();
  const [q, setQ] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<NonNullable<AdminProductQuery['status']>>('all');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setTarget] = useState<AdminProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function setDeleteTarget(target: AdminProduct | null) {
    setDeleteError(null);
    setTarget(target);
  }

  const products = useAsync<{ items: AdminProduct[]; meta: PageMeta }>(
    () => fetchAdminProducts({ q: keyword, status, page }),
    [keyword, status, page],
  );
  usePageRecovery(products, page, setPage);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setKeyword(q.trim());
    setPage(1);
  }

  async function run(id: string, action: () => Promise<unknown>) {
    if (!rows.acquire(id)) return;
    setActionError(null);
    try {
      await action();
      products.reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Thao tác thất bại');
    } finally {
      rows.release(id);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteAdminProduct(deleteTarget.id);
      setDeleteTarget(null);
      products.reload();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Xóa sản phẩm thất bại');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sage m-0">
            Quản trị danh mục
          </p>
          <h1 className="font-display text-2xl font-semibold text-forest-deep m-0 mt-1">
            Sản phẩm
          </h1>
        </div>
        <Link className={buttonClasses({ variant: 'primary', size: 'md' })} to="/admin/products/new">
          Thêm sản phẩm
        </Link>
      </div>

      <div className="flex flex-wrap items-end gap-4 rounded-[14px] border border-border bg-surface p-4">
        <form className="flex-1 min-w-[220px]" role="search" onSubmit={handleSearch}>
          <Input
            type="search"
            label="Tìm kiếm"
            placeholder="Tìm theo tên, SKU, biến thể…"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            aria-label="Tìm sản phẩm"
          />
        </form>
        <div className="w-full sm:w-52">
          <Select
            id="product-status-filter"
            label="Trạng thái"
            value={status}
            options={STATUS_OPTIONS}
            onChange={(event) => {
              setStatus(event.target.value as typeof status);
              setPage(1);
            }}
          />
        </div>
      </div>

      {actionError ? (
        <p
          className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-medium text-danger"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}

      {products.status === 'loading' ? (
        <StateBlock title="Đang tải sản phẩm…" />
      ) : products.status === 'error' ? (
        <StateBlock
          title="Không tải được sản phẩm"
          description={products.error?.message}
          actionLabel="Thử lại"
          onAction={products.reload}
        />
      ) : (products.data?.items.length ?? 0) === 0 ? (
        <StateBlock title="Không có sản phẩm" description="Chưa có sản phẩm phù hợp bộ lọc." />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sản phẩm</TableHead>
                <TableHead>SKU / Biến thể</TableHead>
                <TableHead>Giá từ</TableHead>
                <TableHead>Tồn kho</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.data!.items.map((product) => {
                const variantCount = product.variants?.length ?? 0;
                return (
                  <TableRow key={product.id}>
                    <TableCell>
                      <Link
                        className="font-medium text-forest-deep hover:text-forest transition-colors"
                        to={`/admin/products/${product.id}/edit`}
                      >
                        {product.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs text-forest-deep">{product.sku}</span>
                        {variantCount > 1 ? (
                          <Badge variant="sage">{variantCount} biến thể</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="font-semibold text-forest">
                      {formatVnd(product.effectivePrice)}
                    </TableCell>
                    <TableCell>{product.availableStock}</TableCell>
                    <TableCell>
                      {product.isDeleted ? (
                        <Badge variant="sale">Đã xóa</Badge>
                      ) : product.isActive ? (
                        <Badge variant="forest">Đang bán</Badge>
                      ) : (
                        <Badge variant="default">Ngừng bán</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {!product.isDeleted ? (
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <Link
                            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                            to={`/admin/products/${product.id}/edit`}
                          >
                            Sửa
                          </Link>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={rows.busy.has(product.id)}
                            onClick={() =>
                              void run(product.id, () =>
                                updateAdminProduct(product.id, { isActive: !product.isActive }),
                              )
                            }
                          >
                            {product.isActive ? 'Ngừng bán' : 'Bán lại'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger hover:bg-danger/10"
                            disabled={rows.busy.has(product.id)}
                            onClick={() => setDeleteTarget(product)}
                          >
                            Xóa
                          </Button>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {products.data && products.data.meta.totalPages > 1 ? (
            <Pagination meta={products.data.meta} onPageChange={setPage} />
          ) : null}
        </>
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Xác nhận xóa sản phẩm"
        description={
          deleteTarget
            ? `Bạn có chắc muốn xóa mềm "${deleteTarget.name}"? SKU và slug sẽ được giải phóng để tái sử dụng.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? 'Đang xóa…' : 'Xóa sản phẩm'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-muted m-0">
          Sản phẩm đã xóa sẽ ẩn khỏi cửa hàng nhưng vẫn được giữ nguyên trong lịch sử đơn hàng.
        </p>
        {deleteError ? <p role="alert" className="text-sm text-danger">{deleteError}</p> : null}
      </Dialog>
    </div>
  );
}
