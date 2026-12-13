import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  createAdminProduct,
  deleteAdminProductImage,
  fetchAdminProduct,
  replaceAdminProductImage,
  updateAdminProduct,
  uploadAdminProductImages,
  type AdminProductInput,
  type AdminProductVariantInput,
} from '../../api/admin';
import { fetchBrands, fetchCategories } from '../../api/catalog';
import { StateBlock } from '../../components/StateBlock';
import {
  Badge,
  Button,
  Dialog,
  Input,
  Select,
  buttonClasses,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { AdminProduct, AdminProductVariant } from '../../types/admin';
import type { Brand, Category } from '../../types/catalog';
import { formatVnd } from '../../utils/format';

interface VariantFormRow {
  key: string;
  id?: string;
  label: string;
  sku: string;
  price: string;
  salePrice: string;
  stockOnHand: string;
  lowStockThreshold: string;
  imageUrl: string;
  isActive: boolean;
}

interface FormState {
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  ingredients: string;
  benefits: string;
  usageInstructions: string;
  volume: string;
  skinTypes: string;
  category: string;
  brand: string;
  isActive: boolean;
  variants: VariantFormRow[];
}

function createEmptyVariant(index: number): VariantFormRow {
  return {
    key: `new-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    label: index === 0 ? 'Mặc định' : '',
    sku: '',
    price: '',
    salePrice: '',
    stockOnHand: '0',
    lowStockThreshold: '5',
    imageUrl: '',
    isActive: true,
  };
}

function toVariantRow(variant: AdminProductVariant, index: number): VariantFormRow {
  return {
    key: variant.id || `v-${index}`,
    id: variant.id || undefined,
    label: variant.label,
    sku: variant.sku,
    price: String(variant.price),
    salePrice: variant.salePrice !== null ? String(variant.salePrice) : '',
    stockOnHand: String(variant.stockOnHand),
    lowStockThreshold: String(variant.lowStockThreshold),
    imageUrl: variant.imageUrl ?? '',
    isActive: variant.isActive,
  };
}

const EMPTY_FORM: FormState = {
  name: '',
  slug: '',
  shortDescription: '',
  description: '',
  ingredients: '',
  benefits: '',
  usageInstructions: '',
  volume: '',
  skinTypes: '',
  category: '',
  brand: '',
  isActive: true,
  variants: [createEmptyVariant(0)],
};

function toFormState(product: AdminProduct): FormState {
  const variants =
    product.variants && product.variants.length > 0
      ? product.variants.map(toVariantRow)
      : [
          {
            key: 'legacy-0',
            label: product.volume || 'Mặc định',
            sku: product.sku,
            price: String(product.price),
            salePrice: product.salePrice !== null ? String(product.salePrice) : '',
            stockOnHand: String(product.stockOnHand),
            lowStockThreshold: String(product.lowStockThreshold),
            imageUrl: '',
            isActive: true,
          },
        ];

  return {
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    description: product.description,
    ingredients: product.ingredients,
    benefits: product.benefits.join(', '),
    usageInstructions: product.usageInstructions,
    volume: product.volume,
    skinTypes: product.skinTypes.join(', '),
    category: product.category?.id ?? '',
    brand: product.brand?.id ?? '',
    isActive: product.isActive,
    variants,
  };
}

function csvList(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function imageFileName(url: string): string {
  return url.split('/').pop() ?? '';
}

function ProductImages({ product, onChanged }: { product: AdminProduct; onChanged: (images: AdminProduct['images']) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteImageName, setDeleteImageName] = useState<string | null>(null);
  const replaceInput = useRef<HTMLInputElement | null>(null);
  const replaceTarget = useRef<string | null>(null);

  async function run(action: () => Promise<{ data: AdminProduct }>) {
    setError(null);
    setBusy(true);
    try {
      onChanged((await action()).data.images);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Thao tác ảnh thất bại');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="rounded-[14px] border border-border bg-surface p-6 space-y-4"
      aria-labelledby="images-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="images-heading" className="font-display text-lg font-semibold text-forest-deep m-0">
            Ảnh sản phẩm ({product.images.length}/6)
          </h2>
          <p className="text-xs text-text-muted m-0 mt-1">
            Ảnh tải lên sẽ tự động tối ưu kích thước và nén sang định dạng <code>.webp</code>.
          </p>
        </div>
        <Badge variant="sage">Tự động nén .webp</Badge>
      </div>

      {error ? (
        <p
          className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm font-medium text-danger"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {product.images.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {product.images.map((image) => {
            const fileName = imageFileName(image.url);
            return (
              <figure
                key={image.url}
                className="rounded-[12px] border border-border bg-cream/60 p-3 flex flex-col gap-2 m-0"
              >
                <img
                  src={image.url}
                  alt={image.alt}
                  className="w-full aspect-4/5 object-cover rounded-[8px] border border-border bg-surface"
                />
                <figcaption className="text-xs text-text-muted">
                  {image.isPrimary ? <Badge variant="forest">Ảnh chính</Badge> : 'Ảnh phụ'}
                </figcaption>
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      replaceTarget.current = fileName;
                      replaceInput.current?.click();
                    }}
                  >
                    Thay thế
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger hover:bg-danger/10"
                    disabled={busy}
                    onClick={() => setDeleteImageName(fileName)}
                  >
                    Xóa
                  </Button>
                </div>
              </figure>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-text-muted m-0">Chưa có ảnh nào. Hãy tải lên 1–6 ảnh sản phẩm.</p>
      )}

      <input
        ref={replaceInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          const target = replaceTarget.current;
          event.target.value = '';
          if (!file || !target) return;
          void run(() => replaceAdminProductImage(product.id, target, file));
        }}
      />

      <div className="flex flex-col gap-1.5 pt-2">
        <label htmlFor="product-images-upload" className="text-sm font-medium text-forest-deep">
          Thêm ảnh (tối đa 6 ảnh, mỗi ảnh ≤ 5MB)
        </label>
        <input
          id="product-images-upload"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          disabled={busy || product.images.length >= 6}
          className="text-sm text-forest-deep file:mr-3 file:rounded-[999px] file:border file:border-forest file:bg-transparent file:px-4 file:py-1.5 file:text-xs file:font-semibold file:text-forest hover:file:bg-sage-50 cursor-pointer"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length === 0) return;
            void run(() => uploadAdminProductImages(product.id, files));
          }}
        />
      </div>

      <Dialog
        open={Boolean(deleteImageName)}
        onClose={() => {
          if (!busy) setDeleteImageName(null);
        }}
        title="Xác nhận xóa ảnh"
        description="Ảnh sẽ bị xóa khỏi sản phẩm và tệp lưu trữ."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setDeleteImageName(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (!deleteImageName) return;
                const target = deleteImageName;
                setDeleteImageName(null);
                void run(() => deleteAdminProductImage(product.id, target));
              }}
            >
              Xóa ảnh
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-muted m-0">Bạn có chắc chắn muốn xóa ảnh này?</p>
      </Dialog>
    </section>
  );
}

export function AdminProductFormPage() {
  const { id } = useParams();
  return <ProductForm key={id ?? 'new'} id={id} />;
}

function ProductForm({ id }: { id?: string }) {
  const [uploadedImages, setUploadedImages] = useState<AdminProduct['images']>([]);
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const refs = useAsync<{ categories: Category[]; brands: Brand[] }>(async () => {
    const [categories, brands] = await Promise.all([fetchCategories(), fetchBrands()]);
    return { categories: categories.data, brands: brands.data };
  }, []);

  const product = useAsync<AdminProduct | null>(
    async () => (id ? (await fetchAdminProduct(id)).data : null),
    [id],
  );

  useEffect(() => {
    if (product.data) {
      setForm(toFormState(product.data));
      setUploadedImages(product.data.images);
    }
  }, [product.data]);

  function set<K extends keyof FormState>(field: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateVariant(index: number, patch: Partial<VariantFormRow>) {
    setVariantError(null);
    setForm((current) => ({
      ...current,
      variants: current.variants.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    }));
  }

  function addVariant() {
    setVariantError(null);
    setForm((current) => ({
      ...current,
      variants: [...current.variants, createEmptyVariant(current.variants.length)],
    }));
  }

  function removeVariant(index: number) {
    if (form.variants.length <= 1) {
      setVariantError('Sản phẩm bắt buộc phải có ít nhất 1 biến thể.');
      return;
    }
    setVariantError(null);
    setForm((current) => ({
      ...current,
      variants: current.variants.filter((_, idx) => idx !== index),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setVariantError(null);

    if (form.variants.length === 0) {
      setVariantError('Sản phẩm bắt buộc phải có ít nhất 1 biến thể.');
      return;
    }

    const seenSkus = new Set<string>();
    const variantsPayload: AdminProductVariantInput[] = [];
    for (let i = 0; i < form.variants.length; i += 1) {
      const row = form.variants[i];
      const label = row.label.trim();
      const sku = row.sku.trim().toUpperCase();
      const price = Number(row.price);
      const salePrice = row.salePrice.trim() === '' ? null : Number(row.salePrice);
      const stockOnHand = Number(row.stockOnHand);
      const lowStockThreshold = Number(row.lowStockThreshold || '5');

      if (!label || !sku) {
        setVariantError(`Biến thể #${i + 1}: vui lòng nhập đầy đủ Tên phân loại và SKU.`);
        return;
      }
      if (seenSkus.has(sku)) {
        setVariantError(`SKU biến thể "${sku}" bị trùng lặp trong cùng sản phẩm.`);
        return;
      }
      seenSkus.add(sku);
      if (!Number.isFinite(price) || price < 0) {
        setVariantError(`Biến thể "${label}": giá gốc không hợp lệ.`);
        return;
      }

      variantsPayload.push({
        ...(row.id ? { id: row.id } : {}),
        sku,
        label,
        price,
        salePrice,
        stockOnHand: Number.isFinite(stockOnHand) ? stockOnHand : 0,
        lowStockThreshold: Number.isFinite(lowStockThreshold) ? lowStockThreshold : 5,
        imageUrl: row.imageUrl.trim(),
        isActive: row.isActive,
        displayOrder: i,
      });
    }

    setSaving(true);
    try {
      const payload: AdminProductInput = {
        name: form.name.trim(),
        shortDescription: form.shortDescription.trim(),
        description: form.description,
        ingredients: form.ingredients,
        benefits: csvList(form.benefits),
        usageInstructions: form.usageInstructions,
        volume: form.volume.trim() || variantsPayload[0].label,
        skinTypes: csvList(form.skinTypes),
        category: form.category,
        brand: form.brand,
        isActive: form.isActive,
        variants: variantsPayload,
      };
      if (form.slug.trim()) {
        payload.slug = form.slug.trim();
      }

      if (isEdit && id) {
        await updateAdminProduct(id, payload);
        product.reload();
      } else {
        const created = await createAdminProduct(payload);
        navigate(`/admin/products/${created.data.id}/edit`, { replace: true });
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Lưu sản phẩm thất bại');
    } finally {
      setSaving(false);
    }
  }

  if (isEdit && product.status === 'loading') {
    return (
      <div className="py-6">
        <StateBlock title="Đang tải sản phẩm…" />
      </div>
    );
  }

  if (isEdit && (product.status === 'error' || !product.data)) {
    return (
      <div className="py-6">
        <StateBlock
          title="Không tải được sản phẩm"
          description={product.error?.message}
          actionLabel="Thử lại"
          onAction={product.reload}
        />
      </div>
    );
  }

  const categories = refs.data?.categories ?? [];
  const brands = refs.data?.brands ?? [];

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-2 text-sm text-text-muted" aria-label="Đường dẫn">
        <Link className="hover:text-forest" to="/admin/products">
          Sản phẩm
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-forest-deep font-medium">
          {isEdit ? form.name || 'Chỉnh sửa' : 'Thêm mới'}
        </span>
      </nav>

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sage m-0">
          Danh mục sản phẩm
        </p>
        <h1 className="font-display text-2xl font-semibold text-forest-deep m-0 mt-1">
          {isEdit ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm'}
        </h1>
      </div>

      <form className="space-y-6" onSubmit={handleSubmit}>
        <section className="rounded-[14px] border border-border bg-surface p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-forest-deep m-0">
            Thông tin chung
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              id="p-name"
              label="Tên sản phẩm"
              value={form.name}
              required
              wrapperClassName="md:col-span-2"
              onChange={(event) => set('name', event.target.value)}
            />
            <Input
              id="p-slug"
              label="Slug (để trống = tự tạo từ tên)"
              value={form.slug}
              onChange={(event) => set('slug', event.target.value)}
            />
            <Input
              id="p-volume"
              label="Quy cách hiển thị chung (vd: 30ml / 50ml)"
              value={form.volume}
              onChange={(event) => set('volume', event.target.value)}
            />
            <Select
              id="p-category"
              label="Danh mục"
              value={form.category}
              required
              onChange={(event) => set('category', event.target.value)}
            >
              <option value="">— Chọn danh mục —</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
              {form.category &&
              product.data?.category &&
              !categories.some((category) => category.id === form.category) ? (
                <option value={form.category}>{product.data.category.name} (ngừng dùng)</option>
              ) : null}
            </Select>
            <Select
              id="p-brand"
              label="Thương hiệu"
              value={form.brand}
              required
              onChange={(event) => set('brand', event.target.value)}
            >
              <option value="">— Chọn thương hiệu —</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
              {form.brand &&
              product.data?.brand &&
              !brands.some((brand) => brand.id === form.brand) ? (
                <option value={form.brand}>{product.data.brand.name} (ngừng dùng)</option>
              ) : null}
            </Select>

            <div className="md:col-span-2">
              <label className="inline-flex items-center gap-2.5 text-sm font-medium text-forest-deep cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(event) => set('isActive', event.target.checked)}
                  className="h-4 w-4 accent-forest"
                />
                Đang bán trên storefront
              </label>
            </div>
          </div>
        </section>

        <section
          className="rounded-[14px] border border-border bg-surface p-6 space-y-4"
          aria-labelledby="variants-heading"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="variants-heading"
                className="font-display text-lg font-semibold text-forest-deep m-0"
              >
                Biến thể sản phẩm ({form.variants.length})
              </h2>
              <p className="text-xs text-text-muted m-0 mt-1">
                Quản lý phân loại / dung tích, SKU duy nhất, giá bán và tồn kho từng biến thể.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addVariant}>
              + Thêm biến thể
            </Button>
          </div>

          {variantError ? (
            <p
              className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm font-medium text-danger"
              role="alert"
            >
              {variantError}
            </p>
          ) : null}

          <div className="space-y-3">
            {form.variants.map((variant, index) => (
              <div
                key={variant.key}
                className="rounded-[12px] border border-border bg-cream/50 p-4 space-y-3"
                data-testid={`variant-row-${index}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={variant.isActive ? 'forest' : 'default'}>
                      Biến thể #{index + 1}
                    </Badge>
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-forest-deep cursor-pointer">
                      <input
                        type="checkbox"
                        checked={variant.isActive}
                        onChange={(event) =>
                          updateVariant(index, { isActive: event.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-forest"
                      />
                      Đang bật
                    </label>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-danger hover:bg-danger/10"
                    onClick={() => removeVariant(index)}
                  >
                    Xóa biến thể
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <Input
                    label="Tên phân loại (vd: 30ml, 50ml)"
                    value={variant.label}
                    required
                    onChange={(event) => updateVariant(index, { label: event.target.value })}
                  />
                  <Input
                    label="SKU biến thể"
                    value={variant.sku}
                    required
                    onChange={(event) =>
                      updateVariant(index, { sku: event.target.value.toUpperCase() })
                    }
                  />
                  <Input
                    label="Giá gốc (đ)"
                    type="number"
                    min="0"
                    value={variant.price}
                    required
                    onChange={(event) => updateVariant(index, { price: event.target.value })}
                  />
                  <Input
                    label="Giá khuyến mãi (đ)"
                    type="number"
                    min="0"
                    value={variant.salePrice}
                    onChange={(event) => updateVariant(index, { salePrice: event.target.value })}
                  />
                  <Input
                    label="Tồn kho"
                    type="number"
                    min="0"
                    step="1"
                    value={variant.stockOnHand}
                    required
                    onChange={(event) => updateVariant(index, { stockOnHand: event.target.value })}
                  />
                  <Input
                    label="Ngưỡng cảnh báo tồn"
                    type="number"
                    min="0"
                    step="1"
                    value={variant.lowStockThreshold}
                    onChange={(event) =>
                      updateVariant(index, { lowStockThreshold: event.target.value })
                    }
                  />
                  <div className="sm:col-span-2 lg:col-span-3">
                    {uploadedImages.length > 0 ? (
                      <Select
                        label="Ảnh riêng cho biến thể (tuỳ chọn)"
                        value={variant.imageUrl}
                        onChange={(event) => updateVariant(index, { imageUrl: event.target.value })}
                      >
                        <option value="">— Dùng ảnh chính sản phẩm —</option>
                        {variant.imageUrl && !uploadedImages.some((img) => img.url === variant.imageUrl) ? (
                          <option value={variant.imageUrl}>
                            Ảnh không còn trong danh sách: {imageFileName(variant.imageUrl)}
                          </option>
                        ) : null}
                        {uploadedImages.map((img, imgIdx) => (
                          <option key={img.url} value={img.url}>
                            Ảnh #{imgIdx + 1}: {imageFileName(img.url)}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        label="URL ảnh biến thể (tuỳ chọn)"
                        value={variant.imageUrl}
                        hint={isEdit && variant.imageUrl ? 'Ảnh không còn trong danh sách sản phẩm' : undefined}
                        placeholder="/uploads/products/..."
                        onChange={(event) => updateVariant(index, { imageUrl: event.target.value })}
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[14px] border border-border bg-surface p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-forest-deep m-0">
            Nội dung & Thuộc tính Skincare
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              id="p-short"
              label="Mô tả ngắn"
              value={form.shortDescription}
              wrapperClassName="md:col-span-2"
              onChange={(event) => set('shortDescription', event.target.value)}
            />
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label htmlFor="p-desc" className="text-sm font-medium text-forest-deep">
                Mô tả chi tiết
              </label>
              <textarea
                id="p-desc"
                rows={4}
                value={form.description}
                onChange={(event) => set('description', event.target.value)}
                className="w-full rounded-[8px] border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-forest-deep focus:border-forest"
              />
            </div>
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label htmlFor="p-ingredients" className="text-sm font-medium text-forest-deep">
                Thành phần
              </label>
              <textarea
                id="p-ingredients"
                rows={3}
                value={form.ingredients}
                onChange={(event) => set('ingredients', event.target.value)}
                className="w-full rounded-[8px] border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-forest-deep focus:border-forest"
              />
            </div>
            <Input
              id="p-benefits"
              label="Công dụng (phân tách bằng dấu phẩy)"
              value={form.benefits}
              onChange={(event) => set('benefits', event.target.value)}
            />
            <Input
              id="p-skin"
              label="Loại da phù hợp (phân tách bằng dấu phẩy)"
              value={form.skinTypes}
              onChange={(event) => set('skinTypes', event.target.value)}
            />
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label htmlFor="p-usage" className="text-sm font-medium text-forest-deep">
                Hướng dẫn sử dụng
              </label>
              <textarea
                id="p-usage"
                rows={3}
                value={form.usageInstructions}
                onChange={(event) => set('usageInstructions', event.target.value)}
                className="w-full rounded-[8px] border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-forest-deep focus:border-forest"
              />
            </div>
          </div>

          {formError ? (
            <p
              className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm font-medium text-danger"
              role="alert"
            >
              {formError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Đang lưu…' : isEdit ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
            </Button>
            <Link className={buttonClasses({ variant: 'outline' })} to="/admin/products">
              Quay lại
            </Link>
          </div>
        </section>
      </form>

      {isEdit && product.data ? (
        <>
          <ProductImages
            product={{ ...product.data, images: uploadedImages }}
            onChanged={setUploadedImages}
          />
          <section className="rounded-[14px] border border-border bg-surface p-6">
            <h2 className="font-display text-lg font-semibold text-forest-deep m-0 mb-2">
              Thông tin thêm
            </h2>
            <p className="text-sm text-text-muted m-0">
              Giá hiệu lực từ: {formatVnd(product.data.effectivePrice)} · Tổng tồn khả dụng:{' '}
              {product.data.availableStock} · Đã bán: {product.data.soldCount} · Đánh giá:{' '}
              {product.data.ratingAverage} ({product.data.ratingCount})
            </p>
          </section>
        </>
      ) : (
        <p className="text-sm text-text-muted">
          Lưu sản phẩm trước, sau đó bạn có thể tải ảnh lên (1–6 ảnh, tự động nén .webp).
        </p>
      )}
    </div>
  );
}
