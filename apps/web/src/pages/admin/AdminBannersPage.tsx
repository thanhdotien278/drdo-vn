import { useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../api/client';
import {
  createAdminBanner,
  deleteAdminBanner,
  fetchAdminBanners,
  updateAdminBanner,
  type BannerStatusFilter,
} from '../../api/banners';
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
import { useBusyRows } from '../../hooks/useBusyRows';
import { usePageRecovery } from '../../hooks/usePageRecovery';
import { useAsync } from '../../hooks/useAsync';
import type { AdminBanner } from '../../types/engagement';
import type { PageMeta } from '../../types/catalog';

const STATUS_OPTIONS: Array<{ value: BannerStatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang hiển thị' },
  { value: 'inactive', label: 'Đang ẩn' },
  { value: 'deleted', label: 'Đã xóa' },
];

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIso(local: string): string {
  if (!local) return '';
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function getBannerScheduleStatus(banner: AdminBanner): { label: string; variant: BadgeVariant } {
  if (banner.isDeleted) return { label: 'Đã xóa', variant: 'sale' };
  if (!banner.isActive) return { label: 'Đang ẩn', variant: 'default' };
  const now = Date.now();
  if (banner.startAt && new Date(banner.startAt).getTime() > now) {
    return { label: 'Chờ lịch', variant: 'gold' };
  }
  if (banner.endAt && new Date(banner.endAt).getTime() < now) {
    return { label: 'Hết hạn', variant: 'outline' };
  }
  return { label: 'Đang chạy', variant: 'forest' };
}

interface BannerFormState {
  title: string;
  subtitle: string;
  linkUrl: string;
  imageAlt: string;
  displayOrder: string;
  startAt: string;
  endAt: string;
  isActive: boolean;
}

const EMPTY_FORM: BannerFormState = {
  title: '',
  subtitle: '',
  linkUrl: '',
  imageAlt: '',
  displayOrder: '0',
  startAt: '',
  endAt: '',
  isActive: true,
};

function fromBanner(banner: AdminBanner): BannerFormState {
  return {
    title: banner.title,
    subtitle: banner.subtitle,
    linkUrl: banner.linkUrl,
    imageAlt: banner.imageAlt,
    displayOrder: String(banner.displayOrder),
    startAt: toLocalInput(banner.startAt),
    endAt: toLocalInput(banner.endAt),
    isActive: banner.isActive,
  };
}

/** Story 6.3 — admin banner management: create/edit/reorder/activate/delete with .webp upload & schedule. */
export function AdminBannersPage() {
  const rows = useBusyRows();
  const [status, setStatus] = useState<BannerStatusFilter>('all');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  // undefined: closed, null: creating, banner: editing.
  const [editing, setEditing] = useState<AdminBanner | null>();
  const [form, setForm] = useState<BannerFormState>(EMPTY_FORM);
  const [image, setImage] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminBanner | null>(null);

  const banners = useAsync<{ items: AdminBanner[]; meta: PageMeta }>(
    () => fetchAdminBanners({ status, page }),
    [status, page],
  );
  usePageRecovery(banners, page, setPage);

  function openCreate() {
    setActionError(null);
    setEditing(null);
    setForm(EMPTY_FORM);
    setImage(null);
  }

  function openEdit(banner: AdminBanner) {
    setActionError(null);
    setEditing(banner);
    setForm(fromBanner(banner));
    setImage(null);
  }

  async function run(id: string, action: () => Promise<unknown>) {
    if (!rows.acquire(id)) return;
    setActionError(null);
    try {
      await action();
      banners.reload();
    } catch (error) {
      setActionError(error instanceof ApiRequestError ? error.message : 'Thao tác thất bại');
    } finally {
      rows.release(id);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    setSubmitting(true);
    const fields = {
      title: form.title,
      subtitle: form.subtitle,
      linkUrl: form.linkUrl,
      imageAlt: form.imageAlt,
      displayOrder: Number(form.displayOrder) || 0,
      startAt: toIso(form.startAt),
      endAt: toIso(form.endAt),
      isActive: form.isActive,
    };
    const action = editing
      ? updateAdminBanner(editing.id, fields, image)
      : image
        ? createAdminBanner(fields, image)
        : Promise.reject(new ApiRequestError(400, 'Vui lòng chọn ảnh banner'));
    action
      .then(() => {
        setEditing(undefined);
        banners.reload();
      })
      .catch((error: unknown) => {
        setActionError(error instanceof ApiRequestError ? error.message : 'Lưu banner thất bại');
      })
      .finally(() => setSubmitting(false));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold text-forest-deep m-0">Banner trang chủ</h1>
        <Button variant="primary" onClick={openCreate}>
          Thêm banner
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <Select
          id="banner-status-filter"
          label="Trạng thái"
          wrapperClassName="min-w-[200px]"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(event) => {
            setStatus(event.target.value as BannerStatusFilter);
            setPage(1);
          }}
        />
      </div>

      {actionError ? (
        <p className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm font-medium text-danger" role="alert">
          {actionError}
        </p>
      ) : null}

      {editing !== undefined ? (
        <form
          className="rounded-[14px] border border-border bg-surface p-6 shadow-xs space-y-5"
          onSubmit={handleSubmit}
        >
          <h2 className="font-display text-lg font-semibold text-forest-deep m-0">
            {editing ? 'Sửa banner' : 'Thêm banner'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="banner-title"
              label="Tiêu đề"
              value={form.title}
              maxLength={200}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
            <Input
              id="banner-subtitle"
              label="Phụ đề"
              value={form.subtitle}
              maxLength={500}
              onChange={(event) => setForm({ ...form, subtitle: event.target.value })}
            />
            <Input
              id="banner-link"
              label="Liên kết (ví dụ /products)"
              value={form.linkUrl}
              maxLength={500}
              onChange={(event) => setForm({ ...form, linkUrl: event.target.value })}
            />
            <Input
              id="banner-alt"
              label="Mô tả ảnh"
              value={form.imageAlt}
              maxLength={200}
              onChange={(event) => setForm({ ...form, imageAlt: event.target.value })}
            />
            <Input
              id="banner-order"
              label="Thứ tự hiển thị"
              type="number"
              min={0}
              value={form.displayOrder}
              onChange={(event) => setForm({ ...form, displayOrder: event.target.value })}
            />
            <Input
              key={editing?.id ?? 'create'}
              id="banner-image"
              label={`Ảnh banner ${editing ? '(để trống nếu giữ ảnh cũ)' : ''}`}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(event) => setImage(event.target.files?.[0] ?? null)}
            />
            <Input
              id="banner-start"
              label="Bắt đầu hiển thị"
              type="datetime-local"
              value={form.startAt}
              onChange={(event) => setForm({ ...form, startAt: event.target.value })}
            />
            <Input
              id="banner-end"
              label="Kết thúc hiển thị"
              type="datetime-local"
              value={form.endAt}
              onChange={(event) => setForm({ ...form, endAt: event.target.value })}
            />
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm font-medium text-forest-deep cursor-pointer" htmlFor="banner-active">
                <input
                  id="banner-active"
                  type="checkbox"
                  className="h-4 w-4 accent-forest"
                  checked={form.isActive}
                  onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
                />
                Hiển thị
              </label>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" variant="primary" disabled={submitting || (!!editing && rows.busy.has(editing.id))}>
              {submitting ? 'Đang lưu…' : 'Lưu banner'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditing(undefined);
              }}
            >
              Hủy
            </Button>
          </div>
        </form>
      ) : null}

      {banners.status === 'loading' ? (
        <StateBlock title="Đang tải banner…" />
      ) : banners.status === 'error' ? (
        <StateBlock
          title="Không tải được banner"
          description={banners.error?.message}
          actionLabel="Thử lại"
          onAction={banners.reload}
        />
      ) : (banners.data?.items.length ?? 0) === 0 ? (
        <StateBlock title="Chưa có banner" description="Tạo banner để hiển thị trên trang chủ." />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ảnh</TableHead>
                <TableHead>Tiêu đề</TableHead>
                <TableHead>Thứ tự</TableHead>
                <TableHead>Thời gian</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {banners.data!.items.map((banner) => {
                const badge = getBannerScheduleStatus(banner);
                return (
                  <TableRow key={banner.id}>
                    <TableCell>
                      <img
                        className="h-12 w-24 rounded-[6px] border border-border object-cover"
                        src={banner.imageUrl}
                        alt={banner.imageAlt || banner.title}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-forest-deep">{banner.title || '—'}</div>
                      {banner.linkUrl ? (
                        <div className="text-xs text-text-muted">{banner.linkUrl}</div>
                      ) : null}
                    </TableCell>
                    <TableCell>{banner.displayOrder}</TableCell>
                    <TableCell className="text-xs text-text-muted whitespace-nowrap">
                      {banner.startAt
                        ? new Date(banner.startAt).toLocaleString('vi-VN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '—'}
                      {' → '}
                      {banner.endAt
                        ? new Date(banner.endAt).toLocaleString('vi-VN', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        {!banner.isDeleted ? (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => openEdit(banner)}>
                              Sửa
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={rows.busy.has(banner.id)}
                              onClick={() =>
                                void run(banner.id, () =>
                                  updateAdminBanner(banner.id, { isActive: !banner.isActive }),
                                )
                              }
                            >
                              {banner.isActive ? 'Ẩn' : 'Hiển thị'}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={rows.busy.has(banner.id)}
                              onClick={() => setDeleteTarget(banner)}
                            >
                              Xóa
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {banners.data && banners.data.meta.totalPages > 1 ? (
            <Pagination meta={banners.data.meta} onPageChange={setPage} />
          ) : null}
        </>
      )}

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Xác nhận xóa banner"
        description={
          deleteTarget
            ? `Bạn có chắc muốn xóa banner "${deleteTarget.title || 'Không tiêu đề'}"? Banner sẽ không còn hiển thị trên trang chủ.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!deleteTarget) return;
                const id = deleteTarget.id;
                setDeleteTarget(null);
                void run(id, async () => {
                  await deleteAdminBanner(id);
                  setEditing((current) => current?.id === id ? undefined : current);
                });
              }}
            >
              Xóa banner
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-muted m-0">
          Thao tác này sẽ đánh dấu banner là đã xóa (soft delete) và lưu vết vào nhật ký kiểm toán.
        </p>
      </Dialog>
    </div>
  );
}
