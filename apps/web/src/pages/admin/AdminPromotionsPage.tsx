import { useMemo, useState, type FormEvent } from 'react';
import {
  fetchAdminBrands,
  fetchAdminCategories,
  fetchAdminLoyaltyTiers,
  fetchAdminProducts,
} from '../../api/admin';
import { ApiRequestError } from '../../api/client';
import {
  createAdminPromotion,
  deleteAdminPromotion,
  fetchAdminPromotions,
  updateAdminPromotion,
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
import type { AdminBrand, AdminCategory, AdminProduct } from '../../types/admin';
import type { PageMeta } from '../../types/catalog';
import type { MembershipTier } from '../../types/loyalty';
import type { AdminPromotion } from '../../types/promotion';
import { formatVnd } from '../../utils/format';

const STATUS_OPTIONS: Array<{ value: AdminStatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang bật' },
  { value: 'inactive', label: 'Đang tắt' },
  { value: 'deleted', label: 'Đã xóa' },
];

const DISCOUNT_TYPE_OPTIONS = [
  { value: 'percentage', label: 'Phần trăm (%)' },
  { value: 'fixed_amount', label: 'Số tiền cố định (đ)' },
];

async function fetchAllAdminProducts(): Promise<AdminProduct[]> {
  const items: AdminProduct[] = [];
  let page = 1;
  while (page <= 20) {
    const res = await fetchAdminProducts({ page, limit: 48 });
    items.push(...res.items.filter((item) => !item.isDeleted));
    if (!res.meta.hasNextPage) break;
    page += 1;
  }
  return items;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIso(local: string): string | null {
  if (!local) return null;
  const date = new Date(local);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Định dạng thời gian không hợp lệ.');
  }
  return date.toISOString();
}

function describeDiscount(promotion: AdminPromotion): string {
  const base =
    promotion.discountType === 'percentage'
      ? `${promotion.discountValue}%`
      : formatVnd(promotion.discountValue);
  return promotion.discountType === 'percentage' && promotion.maxDiscountAmount != null
    ? `${base} (tối đa ${formatVnd(promotion.maxDiscountAmount)})`
    : base;
}

function describeScope(promotion: AdminPromotion): string {
  const parts: string[] = [];
  if (promotion.productIds.length > 0) parts.push(`${promotion.productIds.length} sản phẩm`);
  if (promotion.categoryIds.length > 0) parts.push(`${promotion.categoryIds.length} danh mục`);
  if (promotion.brandIds.length > 0) parts.push(`${promotion.brandIds.length} thương hiệu`);
  if (promotion.tierCodes.length > 0) parts.push(`Hạng: ${promotion.tierCodes.join(', ')}`);
  return parts.length > 0 ? parts.join(' · ') : 'Toàn shop';
}

interface PromotionFormState {
  name: string;
  discountType: 'percentage' | 'fixed_amount';
  discountValue: string;
  maxDiscountAmount: string;
  minOrderTotal: string;
  startAt: string;
  endAt: string;
  tierCodes: string[];
  productIds: string[];
  categoryIds: string[];
  brandIds: string[];
  isActive: boolean;
}

const EMPTY_FORM: PromotionFormState = {
  name: '',
  discountType: 'percentage',
  discountValue: '',
  maxDiscountAmount: '',
  minOrderTotal: '0',
  startAt: '',
  endAt: '',
  tierCodes: [],
  productIds: [],
  categoryIds: [],
  brandIds: [],
  isActive: true,
};

function fromPromotion(promotion: AdminPromotion): PromotionFormState {
  return {
    name: promotion.name,
    discountType: promotion.discountType,
    discountValue: String(promotion.discountValue),
    maxDiscountAmount:
      promotion.discountType === 'percentage' && promotion.maxDiscountAmount != null
        ? String(promotion.maxDiscountAmount)
        : '',
    minOrderTotal: String(promotion.minOrderTotal),
    startAt: toLocalInput(promotion.startAt),
    endAt: toLocalInput(promotion.endAt),
    tierCodes: promotion.tierCodes.map((code) => code.toUpperCase()),
    productIds: promotion.productIds,
    categoryIds: promotion.categoryIds,
    brandIds: promotion.brandIds,
    isActive: promotion.isActive,
  };
}

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function AdminPromotionsPage() {
  const { showToast } = useToast();
  const [status, setStatus] = useState<AdminStatusFilter>('all');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminPromotion | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<PromotionFormState>(EMPTY_FORM);
  const [productQuery, setProductQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdminPromotion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const promotions = useAsync<{ items: AdminPromotion[]; meta: PageMeta }>(
    () => fetchAdminPromotions({ status, page }),
    [status, page],
  );
  usePageRecovery(promotions, page, setPage);
  const categories = useAsync<AdminCategory[]>(
    async () => (await fetchAdminCategories()).data.filter((item) => !item.isDeleted),
    [],
  );
  const brands = useAsync<AdminBrand[]>(async () => (await fetchAdminBrands()).data.filter((item) => !item.isDeleted), []);
  const tiers = useAsync<MembershipTier[]>(
    async () => (await fetchAdminLoyaltyTiers()).data,
    [],
  );
  const products = useAsync<AdminProduct[]>(fetchAllAdminProducts, []);

  const filteredProducts = useMemo(() => {
    const list = products.data ?? [];
    const q = productQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q),
    );
  }, [products.data, productQuery]);

  const missingTierCodes = useMemo(() => {
    const known = new Set((tiers.data ?? []).map((t) => t.code.toUpperCase()));
    return form.tierCodes.filter((code) => !known.has(code));
  }, [tiers.data, form.tierCodes]);

  const missingCategoryIds = useMemo(() => {
    const known = new Set((categories.data ?? []).map((c) => c.id));
    return form.categoryIds.filter((id) => !known.has(id));
  }, [categories.data, form.categoryIds]);

  const missingBrandIds = useMemo(() => {
    const known = new Set((brands.data ?? []).map((b) => b.id));
    return form.brandIds.filter((id) => !known.has(id));
  }, [brands.data, form.brandIds]);

  const missingProductIds = useMemo(() => {
    const known = new Set((products.data ?? []).map((p) => p.id));
    return form.productIds.filter((id) => !known.has(id));
  }, [products.data, form.productIds]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setProductQuery('');
    setFormOpen(true);
  }

  function openEdit(promotion: AdminPromotion) {
    setEditing(promotion);
    setForm(fromPromotion(promotion));
    setFormError(null);
    setProductQuery('');
    setFormOpen(true);
  }

  async function handleToggleActive(promotion: AdminPromotion) {
    setActionError(null);
    setTogglingId(promotion.id);
    try {
      await updateAdminPromotion(promotion.id, { isActive: !promotion.isActive });
      showToast(
        promotion.isActive ? 'Đã tắt chương trình.' : 'Đã bật chương trình.',
        'success',
      );
      promotions.reload();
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

    const discountValue = Number(form.discountValue);
    if (!Number.isFinite(discountValue) || discountValue < 1) {
      setFormError('Giá trị giảm phải lớn hơn hoặc bằng 1.');
      return;
    }
    if (form.discountType === 'percentage' && discountValue > 100) {
      setFormError('Giá trị phần trăm không được vượt quá 100.');
      return;
    }
    const maxDiscountAmount =
      form.discountType === 'percentage' && form.maxDiscountAmount.trim() !== ''
        ? Number(form.maxDiscountAmount)
        : null;
    if (maxDiscountAmount !== null && (!Number.isFinite(maxDiscountAmount) || maxDiscountAmount < 1)) {
      setFormError('Giảm tối đa phải lớn hơn hoặc bằng 1.');
      return;
    }
    if (form.startAt && form.endAt && new Date(form.startAt) > new Date(form.endAt)) {
      setFormError('Ngày bắt đầu phải trước ngày kết thúc.');
      return;
    }

    try {
      setSubmitting(true);
      const fields = {
        name: form.name.trim(),
        discountType: form.discountType,
        discountValue,
        maxDiscountAmount,
        minOrderTotal: Number(form.minOrderTotal) || 0,
        startAt: toIso(form.startAt),
        endAt: toIso(form.endAt),
        tierCodes: form.tierCodes.map((code) => code.toUpperCase()),
        productIds: form.productIds,
        categoryIds: form.categoryIds,
        brandIds: form.brandIds,
        isActive: form.isActive,
      };
      if (editing) {
        await updateAdminPromotion(editing.id, fields);
        showToast('Đã cập nhật chương trình khuyến mãi.', 'success');
      } else {
        await createAdminPromotion(fields);
        showToast('Đã tạo chương trình khuyến mãi.', 'success');
      }
      setFormOpen(false);
      setEditing(null);
      promotions.reload();
    } catch (error) {
      setFormError(
        error instanceof ApiRequestError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Lưu chương trình thất bại',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteAdminPromotion(confirmDelete.id);
      showToast(`Đã xóa chương trình "${confirmDelete.name}".`, 'success');
      setConfirmDelete(null);
      promotions.reload();
    } catch (error) {
      const msg = error instanceof ApiRequestError ? error.message : 'Xóa chương trình thất bại';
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
            Chương trình khuyến mãi
          </h1>
          <p className="mt-1 text-sm text-text-muted m-0">
            Thiết lập mức giảm, thời gian áp dụng, hạng thành viên và phạm vi sản phẩm.
          </p>
        </div>
        <Button onClick={openCreate}>Thêm chương trình</Button>
      </div>

      <div className="flex flex-wrap items-end gap-4 rounded-[14px] border border-border bg-surface p-4">
        <Select
          id="promo-status-filter"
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

      {promotions.status === 'loading' ? (
        <StateBlock title="Đang tải chương trình…" />
      ) : promotions.status === 'error' ? (
        <StateBlock
          title="Không tải được chương trình"
          description={promotions.error?.message}
          actionLabel="Thử lại"
          onAction={promotions.reload}
        />
      ) : (promotions.data?.items.length ?? 0) === 0 ? (
        <StateBlock
          title="Chưa có chương trình"
          description="Tạo chương trình khuyến mãi rồi gắn mã giảm giá vào."
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tên</TableHead>
                <TableHead>Giảm giá</TableHead>
                <TableHead>Phạm vi</TableHead>
                <TableHead>Đơn tối thiểu</TableHead>
                <TableHead>Thời gian</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {promotions.data!.items.map((promotion) => (
                <TableRow key={promotion.id}>
                  <TableCell className="font-medium text-forest-deep">{promotion.name}</TableCell>
                  <TableCell>{describeDiscount(promotion)}</TableCell>
                  <TableCell className="text-text-muted">{describeScope(promotion)}</TableCell>
                  <TableCell>
                    {promotion.minOrderTotal > 0 ? formatVnd(promotion.minOrderTotal) : '—'}
                  </TableCell>
                  <TableCell className="text-text-muted whitespace-nowrap">
                    {promotion.startAt
                      ? new Date(promotion.startAt).toLocaleDateString('vi-VN')
                      : '—'}
                    {' → '}
                    {promotion.endAt
                      ? new Date(promotion.endAt).toLocaleDateString('vi-VN')
                      : '—'}
                  </TableCell>
                  <TableCell>
                    {promotion.isDeleted ? (
                      <Badge variant="sale">Đã xóa</Badge>
                    ) : promotion.isActive ? (
                      <Badge variant="sage">Đang bật</Badge>
                    ) : (
                      <Badge variant="gold">Đang tắt</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      {!promotion.isDeleted ? (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => openEdit(promotion)}>
                            Sửa
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={togglingId === promotion.id}
                            onClick={() => void handleToggleActive(promotion)}
                          >
                            {promotion.isActive ? 'Tắt' : 'Bật'}
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => setConfirmDelete(promotion)}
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
          {promotions.data && promotions.data.meta.totalPages > 1 ? (
            <Pagination meta={promotions.data.meta} onPageChange={setPage} />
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
        title={editing ? 'Sửa chương trình khuyến mãi' : 'Thêm chương trình khuyến mãi'}
        maxWidthClassName="max-w-3xl"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="max-h-[68vh] space-y-4 overflow-y-auto pr-1">
            {formError ? (
              <div
                role="alert"
                className="rounded-[10px] border border-danger bg-surface px-3.5 py-2.5 text-sm font-medium text-danger"
              >
                {formError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                id="promo-name"
                label="Tên chương trình"
                required
                maxLength={200}
                wrapperClassName="sm:col-span-2"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
              <Select
                id="promo-type"
                label="Loại giảm giá"
                options={DISCOUNT_TYPE_OPTIONS}
                value={form.discountType}
                onChange={(event) => {
                  const nextType = event.target.value as PromotionFormState['discountType'];
                  setForm({
                    ...form,
                    discountType: nextType,
                    maxDiscountAmount: nextType === 'fixed_amount' ? '' : form.maxDiscountAmount,
                  });
                }}
              />
              <Input
                id="promo-value"
                label={`Giá trị ${form.discountType === 'percentage' ? '(%)' : '(đ)'}`}
                type="number"
                required
                min={1}
                max={form.discountType === 'percentage' ? 100 : undefined}
                value={form.discountValue}
                onChange={(event) => setForm({ ...form, discountValue: event.target.value })}
              />
              {form.discountType === 'percentage' ? (
                <Input
                  id="promo-max"
                  label="Giảm tối đa (đ)"
                  hint="Để trống nếu không giới hạn"
                  type="number"
                  min={1}
                  value={form.maxDiscountAmount}
                  onChange={(event) => setForm({ ...form, maxDiscountAmount: event.target.value })}
                />
              ) : null}
              <Input
                id="promo-min-order"
                label="Đơn tối thiểu (đ)"
                type="number"
                min={0}
                value={form.minOrderTotal}
                onChange={(event) => setForm({ ...form, minOrderTotal: event.target.value })}
              />
              <Input
                id="promo-start"
                label="Bắt đầu"
                type="datetime-local"
                value={form.startAt}
                onChange={(event) => setForm({ ...form, startAt: event.target.value })}
              />
              <Input
                id="promo-end"
                label="Kết thúc"
                type="datetime-local"
                value={form.endAt}
                onChange={(event) => setForm({ ...form, endAt: event.target.value })}
              />
            </div>

            <fieldset className="space-y-1.5 border-0 p-0 m-0">
              <legend className="text-sm font-medium text-forest-deep">
                Hạng thành viên áp dụng{' '}
                <span className="text-xs font-normal text-text-muted">(không chọn = tất cả)</span>
              </legend>
              {tiers.status === 'error' ? (
                <p className="text-xs text-danger m-0">
                  Không tải được danh sách hạng.{' '}
                  <button type="button" className="underline" onClick={tiers.reload}>
                    Thử lại
                  </button>
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(tiers.data ?? []).map((tier) => {
                    const code = tier.code.toUpperCase();
                    const checked = form.tierCodes.includes(code);
                    return (
                      <label
                        key={tier.id}
                        className={[
                          'inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                          checked
                            ? 'border-forest bg-sage-50 text-forest-deep'
                            : 'border-border-strong bg-surface text-text-muted hover:border-sage',
                        ].join(' ')}
                      >
                        <input
                          type="checkbox"
                          className="accent-forest"
                          checked={checked}
                          onChange={() =>
                            setForm({ ...form, tierCodes: toggleValue(form.tierCodes, code) })
                          }
                        />
                        {tier.name} ({code})
                      </label>
                    );
                  })}
                  {missingTierCodes.map((code) => (
                    <label
                      key={code}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-forest bg-sage-50 px-3 py-1.5 text-xs font-medium text-forest-deep"
                    >
                      <input
                        type="checkbox"
                        className="accent-forest"
                        checked
                        onChange={() =>
                          setForm({ ...form, tierCodes: toggleValue(form.tierCodes, code) })
                        }
                      />
                      {code} (không có trong danh sách)
                    </label>
                  ))}
                  {(tiers.data ?? []).length === 0 && missingTierCodes.length === 0 ? (
                    <span className="text-xs text-text-muted">Chưa có cấu hình hạng thành viên.</span>
                  ) : null}
                </div>
              )}
            </fieldset>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <fieldset className="space-y-1.5 border-0 p-0 m-0">
                <legend className="text-sm font-medium text-forest-deep">
                  Danh mục áp dụng
                </legend>
                {categories.status === 'error' ? (
                  <p className="text-xs text-danger m-0">
                    Không tải được danh mục.{' '}
                    <button type="button" className="underline" onClick={categories.reload}>
                      Thử lại
                    </button>
                  </p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-[8px] border border-border-strong bg-surface p-2.5">
                    {(categories.data ?? []).map((category) => (
                      <label
                        key={category.id}
                        className="flex cursor-pointer items-center gap-2 text-sm text-forest-deep"
                      >
                        <input
                          type="checkbox"
                          className="accent-forest"
                          checked={form.categoryIds.includes(category.id)}
                          onChange={() =>
                            setForm({
                              ...form,
                              categoryIds: toggleValue(form.categoryIds, category.id),
                            })
                          }
                        />
                        <span>{category.name}</span>
                      </label>
                    ))}
                    {missingCategoryIds.map((id) => (
                      <label
                        key={id}
                        className="flex cursor-pointer items-center gap-2 text-sm text-text-muted"
                      >
                        <input
                          type="checkbox"
                          className="accent-forest"
                          checked
                          onChange={() =>
                            setForm({
                              ...form,
                              categoryIds: toggleValue(form.categoryIds, id),
                            })
                          }
                        />
                        <span>Danh mục ({id})</span>
                      </label>
                    ))}
                    {(categories.data ?? []).length === 0 && missingCategoryIds.length === 0 ? (
                      <span className="text-xs text-text-muted">Chưa có danh mục.</span>
                    ) : null}
                  </div>
                )}
              </fieldset>

              <fieldset className="space-y-1.5 border-0 p-0 m-0">
                <legend className="text-sm font-medium text-forest-deep">
                  Thương hiệu áp dụng
                </legend>
                {brands.status === 'error' ? (
                  <p className="text-xs text-danger m-0">
                    Không tải được thương hiệu.{' '}
                    <button type="button" className="underline" onClick={brands.reload}>
                      Thử lại
                    </button>
                  </p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-[8px] border border-border-strong bg-surface p-2.5">
                    {(brands.data ?? []).map((brand) => (
                      <label
                        key={brand.id}
                        className="flex cursor-pointer items-center gap-2 text-sm text-forest-deep"
                      >
                        <input
                          type="checkbox"
                          className="accent-forest"
                          checked={form.brandIds.includes(brand.id)}
                          onChange={() =>
                            setForm({ ...form, brandIds: toggleValue(form.brandIds, brand.id) })
                          }
                        />
                        <span>{brand.name}</span>
                      </label>
                    ))}
                    {missingBrandIds.map((id) => (
                      <label
                        key={id}
                        className="flex cursor-pointer items-center gap-2 text-sm text-text-muted"
                      >
                        <input
                          type="checkbox"
                          className="accent-forest"
                          checked
                          onChange={() =>
                            setForm({ ...form, brandIds: toggleValue(form.brandIds, id) })
                          }
                        />
                        <span>Thương hiệu ({id})</span>
                      </label>
                    ))}
                    {(brands.data ?? []).length === 0 && missingBrandIds.length === 0 ? (
                      <span className="text-xs text-text-muted">Chưa có thương hiệu.</span>
                    ) : null}
                  </div>
                )}
              </fieldset>
            </div>

            <fieldset className="space-y-2 border-0 p-0 m-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="text-sm font-medium text-forest-deep">
                  Sản phẩm áp dụng{' '}
                  <span className="text-xs font-normal text-text-muted">
                    ({form.productIds.length} đã chọn)
                  </span>
                </legend>
                <input
                  type="search"
                  aria-label="Tìm sản phẩm theo tên hoặc SKU"
                  placeholder="Tìm sản phẩm theo tên hoặc SKU…"
                  value={productQuery}
                  onChange={(event) => setProductQuery(event.target.value)}
                  className="w-60 rounded-[8px] border border-border-strong bg-surface px-3 py-1.5 text-xs text-forest-deep focus-visible:outline-3 focus-visible:outline-forest focus-visible:outline-offset-2"
                />
              </div>
              {products.status === 'error' ? (
                <p className="text-xs text-danger m-0">
                  Không tải được danh sách sản phẩm.{' '}
                  <button type="button" className="underline" onClick={products.reload}>
                    Thử lại
                  </button>
                </p>
              ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-[8px] border border-border-strong bg-surface p-2.5">
                  {filteredProducts.map((product) => (
                    <label
                      key={product.id}
                      className="flex cursor-pointer items-center justify-between gap-2 text-sm text-forest-deep"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="accent-forest"
                          checked={form.productIds.includes(product.id)}
                          onChange={() =>
                            setForm({
                              ...form,
                              productIds: toggleValue(form.productIds, product.id),
                            })
                          }
                        />
                        <span>{product.name}</span>
                      </span>
                      <span className="text-xs text-text-muted">{product.sku}</span>
                    </label>
                  ))}
                  {missingProductIds.map((id) => (
                    <label
                      key={id}
                      className="flex cursor-pointer items-center gap-2 text-sm text-text-muted"
                    >
                      <input
                        type="checkbox"
                        className="accent-forest"
                        checked
                        onChange={() =>
                          setForm({
                            ...form,
                            productIds: toggleValue(form.productIds, id),
                          })
                        }
                      />
                      <span>Sản phẩm ({id})</span>
                    </label>
                  ))}
                  {filteredProducts.length === 0 && missingProductIds.length === 0 ? (
                    <span className="text-xs text-text-muted">Không tìm thấy sản phẩm phù hợp.</span>
                  ) : null}
                </div>
              )}
            </fieldset>

            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-forest-deep">
              <input
                id="promo-active"
                type="checkbox"
                className="accent-forest"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              Đang bật chương trình
            </label>
          </div>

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
              {submitting ? 'Đang lưu…' : 'Lưu chương trình'}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={confirmDelete !== null}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title="Xóa chương trình khuyến mãi"
        description={
          confirmDelete
            ? `Bạn có chắc muốn xóa "${confirmDelete.name}"? Chương trình sẽ bị tắt và chuyển sang trạng thái đã xóa.`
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
          Thao tác này không xóa dữ liệu lịch sử đơn hàng đã áp dụng chương trình trước đó.
        </p>
      </Dialog>
    </div>
  );
}
