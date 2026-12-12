import { useEffect, useState, type FormEvent } from 'react';
import {
  createAdminBrand,
  createAdminCategory,
  deleteAdminBrand,
  deleteAdminCategory,
  fetchAdminBrands,
  fetchAdminCategories,
  updateAdminBrand,
  updateAdminCategory,
  type AdminTaxonomyInput,
} from '../../api/admin';
import { ApiRequestError } from '../../api/client';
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
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { AdminBrand, AdminCategory } from '../../types/admin';

type TaxonomyKind = 'category' | 'brand';

type TaxonomyItem = AdminCategory | AdminBrand;

const CONFIG: Record<
  TaxonomyKind,
  {
    title: string;
    extraFields: Array<{ key: 'imageUrl' | 'logoUrl' | 'country'; label: string }>;
    fetchAll: () => Promise<{ data: TaxonomyItem[] }>;
    create: (input: AdminTaxonomyInput) => Promise<unknown>;
    update: (id: string, input: Partial<AdminTaxonomyInput>) => Promise<unknown>;
    remove: (id: string) => Promise<unknown>;
    inUseCode: string;
  }
> = {
  category: {
    title: 'Danh mục',
    extraFields: [{ key: 'imageUrl', label: 'Ảnh danh mục (URL)' }],
    fetchAll: fetchAdminCategories,
    create: createAdminCategory,
    update: updateAdminCategory,
    remove: deleteAdminCategory,
    inUseCode: 'CATEGORY_IN_USE',
  },
  brand: {
    title: 'Thương hiệu',
    extraFields: [
      { key: 'logoUrl', label: 'Logo (URL)' },
      { key: 'country', label: 'Quốc gia' },
    ],
    fetchAll: fetchAdminBrands,
    create: createAdminBrand,
    update: updateAdminBrand,
    remove: deleteAdminBrand,
    inUseCode: 'BRAND_IN_USE',
  },
};

interface TaxonomyForm {
  name: string;
  slug: string;
  description: string;
  displayOrder: string;
  isActive: boolean;
  imageUrl: string;
  logoUrl: string;
  country: string;
}

const EMPTY_FORM: TaxonomyForm = {
  name: '',
  slug: '',
  description: '',
  displayOrder: '0',
  isActive: true,
  imageUrl: '',
  logoUrl: '',
  country: '',
};

function toForm(item: TaxonomyItem): TaxonomyForm {
  return {
    name: item.name,
    slug: item.slug,
    description: item.description,
    displayOrder: String(item.displayOrder ?? 0),
    isActive: item.isActive,
    imageUrl: 'imageUrl' in item ? item.imageUrl : '',
    logoUrl: 'logoUrl' in item ? item.logoUrl : '',
    country: 'country' in item ? item.country : '',
  };
}

function formatDeleteError(caught: unknown, item: TaxonomyItem, kind: TaxonomyKind): string {
  const config = CONFIG[kind];
  if (caught instanceof ApiRequestError && caught.code === config.inUseCode) {
    return `${item.name} đang được sản phẩm sử dụng — hãy chuyển sản phẩm sang ${config.title.toLowerCase()} khác trước.`;
  }
  return caught instanceof Error ? caught.message : 'Xóa thất bại';
}

export function AdminTaxonomyPage({ kind }: { kind: TaxonomyKind }) {
  const config = CONFIG[kind];
  const items = useAsync<TaxonomyItem[]>(async () => (await config.fetchAll()).data, [kind]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TaxonomyForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<TaxonomyItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
    setDeleteTarget(null);
    setDeleteError(null);
  }, [kind]);

  function set<K extends keyof TaxonomyForm>(field: K, value: TaxonomyForm[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload: AdminTaxonomyInput = {
        name: form.name.trim(),
        description: form.description,
        displayOrder: Number(form.displayOrder) || 0,
        isActive: form.isActive,
      };
      if (form.slug.trim()) payload.slug = form.slug.trim();
      if (kind === 'category') payload.imageUrl = form.imageUrl.trim();
      if (kind === 'brand') {
        payload.logoUrl = form.logoUrl.trim();
        payload.country = form.country.trim();
      }
      if (editingId) {
        await config.update(editingId, payload);
      } else {
        await config.create(payload);
      }
      resetForm();
      items.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Lưu thất bại');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(item: TaxonomyItem) {
    setError(null);
    setTogglingId(item.id);
    try {
      await config.update(item.id, { isActive: !item.isActive });
      if (editingId === item.id) {
        setForm((current) => ({ ...current, isActive: !item.isActive }));
      }
      items.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Cập nhật trạng thái thất bại');
    } finally {
      setTogglingId(null);
    }
  }

  function openDeleteDialog(item: TaxonomyItem) {
    setDeleteTarget(item);
    setDeleteError(null);
  }

  function closeDeleteDialog() {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await config.remove(deleteTarget.id);
      if (editingId === deleteTarget.id) {
        resetForm();
      }
      setDeleteTarget(null);
      items.reload();
    } catch (caught) {
      const message = formatDeleteError(caught, deleteTarget, kind);
      setDeleteError(message);
      setError(message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-2xl font-semibold text-forest-deep m-0">
          {config.title}
        </h1>
        <span className="text-sm text-text-muted">
          Quản lý {config.title.toLowerCase()} và thứ tự hiển thị trên storefront
        </span>
      </div>

      <section className="rounded-[14px] border border-border bg-surface p-5 sm:p-6">
        <h2 className="font-display text-lg font-semibold text-forest-deep mt-0 mb-4">
          {editingId ? `Chỉnh sửa ${config.title.toLowerCase()}` : `Thêm ${config.title.toLowerCase()} mới`}
        </h2>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="t-name"
              label="Tên"
              value={form.name}
              required
              onChange={(event) => set('name', event.target.value)}
            />
            <Input
              id="t-slug"
              label="Slug (để trống = tự tạo)"
              value={form.slug}
              onChange={(event) => set('slug', event.target.value)}
            />
            <Input
              id="t-order"
              label="Thứ tự hiển thị"
              type="number"
              min="0"
              step="1"
              value={form.displayOrder}
              onChange={(event) => set('displayOrder', event.target.value)}
            />
            {config.extraFields.map((field) => (
              <Input
                key={field.key}
                id={`t-${field.key}`}
                label={field.label}
                value={form[field.key]}
                onChange={(event) => set(field.key, event.target.value)}
              />
            ))}
            <Input
              id="t-desc"
              label="Mô tả"
              wrapperClassName="sm:col-span-2 lg:col-span-2"
              value={form.description}
              onChange={(event) => set('description', event.target.value)}
            />
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-forest-deep cursor-pointer">
            <input
              type="checkbox"
              className="h-4 w-4 accent-forest rounded"
              checked={form.isActive}
              onChange={(event) => set('isActive', event.target.checked)}
            />
            Hiển thị trên storefront
          </label>

          {error ? (
            <p className="text-sm font-medium text-danger m-0" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Đang lưu…' : editingId ? 'Lưu thay đổi' : 'Thêm mới'}
            </Button>
            {editingId ? (
              <Button type="button" variant="outline" onClick={resetForm}>
                Hủy chỉnh sửa
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      {items.status === 'loading' ? (
        <StateBlock title={`Đang tải ${config.title.toLowerCase()}…`} />
      ) : items.status === 'error' ? (
        <StateBlock
          title="Không tải được dữ liệu"
          description={items.error?.message}
          actionLabel="Thử lại"
          onAction={items.reload}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tên</TableHead>
              <TableHead>Slug</TableHead>
              <TableHead>Thứ tự</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(items.data ?? []).map((item) => (
              <TableRow key={item.id}>
                <TableCell className="font-medium">{item.name}</TableCell>
                <TableCell className="text-text-muted">{item.slug}</TableCell>
                <TableCell>{item.displayOrder}</TableCell>
                <TableCell>
                  {item.isDeleted ? (
                    <Badge variant="sale">Đã xóa</Badge>
                  ) : item.isActive ? (
                    <Badge variant="sage">Hiển thị</Badge>
                  ) : (
                    <Badge variant="default">Ẩn</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.isDeleted ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingId(item.id);
                            setForm(toForm(item));
                            setError(null);
                          }}
                        >
                          Sửa
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={togglingId === item.id}
                          onClick={() => void handleToggleActive(item)}
                        >
                          {togglingId === item.id
                            ? 'Đang cập nhật…'
                            : item.isActive
                              ? 'Ẩn'
                              : 'Hiển thị'}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => openDeleteDialog(item)}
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
      )}

      <Dialog
        open={deleteTarget !== null}
        onClose={closeDeleteDialog}
        title={`Xác nhận xóa ${config.title.toLowerCase()}`}
        description={
          deleteTarget
            ? `Bạn có chắc muốn xóa ${config.title.toLowerCase()} "${deleteTarget.name}"? Thao tác này sẽ ẩn mục khỏi hệ thống.`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={closeDeleteDialog} disabled={deleting}>
              Hủy
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
            >
              {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
            </Button>
          </>
        }
      >
        {deleteError ? (
          <p className="rounded-[8px] border border-danger/30 bg-danger/5 p-3 text-sm font-medium text-danger m-0" role="alert">
            {deleteError}
          </p>
        ) : (
          <p className="text-sm text-text-muted m-0">
            Nếu {config.title.toLowerCase()} vẫn còn sản phẩm đang tham chiếu, hệ thống sẽ từ chối xóa để bảo toàn dữ liệu.
          </p>
        )}
      </Dialog>
    </div>
  );
}
