import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchBrands, fetchCategories, fetchProducts } from '../api/catalog';
import { PageContainer } from '../components/PageContainer';
import { Pagination } from '../components/Pagination';
import { ProductGrid } from '../components/ProductCard';
import { LoadingGrid, StateBlock } from '../components/StateBlock';
import { Drawer } from '../components/ui/Drawer';
import { useAsync } from '../hooks/useAsync';
import { useDocumentMeta } from '../hooks/useDocumentMeta';
import type { Availability, Brand, Category, PageMeta, ProductListItem, ProductSort } from '../types/catalog';

const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'price_asc', label: 'Giá tăng dần' },
  { value: 'price_desc', label: 'Giá giảm dần' },
  { value: 'popular', label: 'Bán chạy' },
];

const AVAILABILITY_OPTIONS: { value: Availability; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'in_stock', label: 'Còn hàng' },
  { value: 'out_of_stock', label: 'Hết hàng' },
];

const SKIN_TYPE_OPTIONS = [
  'Da dầu',
  'Da khô',
  'Da hỗn hợp',
  'Da nhạy cảm',
  'Da mụn',
  'Da thường',
  'Mọi loại da',
];

export function parseProductParams(params: URLSearchParams) {
  const page = Number(params.get('page'));
  const price = (key: string) => {
    const raw = params.get(key)?.trim();
    const value = Number(raw);
    return raw && Number.isFinite(value) && value >= 0 ? String(value) : '';
  };
  const minPrice = price('minPrice');
  const maxPrice = price('maxPrice');
  const reversed = minPrice && maxPrice && Number(minPrice) > Number(maxPrice);
  const list = (key: string) =>
    (params.get(key) ?? '').split(',').map((item) => item.trim()).filter(Boolean).slice(0, 20);

  return {
    keyword: (params.get('q') ?? '').trim().slice(0, 120),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    sort: SORT_OPTIONS.find(({ value }) => value === params.get('sort'))?.value ?? 'newest',
    availability: AVAILABILITY_OPTIONS.find(({ value }) => value === params.get('availability'))?.value ?? 'all',
    selectedCategories: list('category'),
    selectedBrands: list('brand'),
    selectedSkinTypes: list('skinTypes'),
    minPrice: reversed ? '' : minPrice,
    maxPrice: reversed ? '' : maxPrice,
  };
}

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

interface FilterState {
  categories: string[];
  brands: string[];
  skinTypes: string[];
  minPrice: string;
  maxPrice: string;
  availability: Availability;
}

interface FilterFieldsProps {
  categories: Category[];
  categoriesError: boolean;
  brands: Brand[];
  brandsError: boolean;
  state: FilterState;
  radioName: string;
  onToggleCategory: (slug: string) => void;
  onToggleBrand: (slug: string) => void;
  onToggleSkinType: (skinType: string) => void;
  onMinPriceChange: (value: string) => void;
  onMaxPriceChange: (value: string) => void;
  onAvailabilityChange: (value: Availability) => void;
  onPriceSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}

function FilterFields({
  categories,
  categoriesError,
  brands,
  brandsError,
  state,
  radioName,
  onToggleCategory,
  onToggleBrand,
  onToggleSkinType,
  onMinPriceChange,
  onMaxPriceChange,
  onAvailabilityChange,
  onPriceSubmit,
}: FilterFieldsProps) {
  return (
    <>
      <fieldset className="filter-group">
        <legend>Loại da</legend>
        <div className="skin-chips">
          {SKIN_TYPE_OPTIONS.map((skinType) => {
            const active = state.skinTypes.includes(skinType);
            return (
              <button
                key={skinType}
                type="button"
                className="skin-chip"
                aria-pressed={active}
                onClick={() => onToggleSkinType(skinType)}
              >
                {skinType}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="filter-group">
        <legend>Danh mục</legend>
        {categories.map((category) => (
          <label key={category.id} className="checkbox">
            <input
              type="checkbox"
              checked={state.categories.includes(category.slug)}
              onChange={() => onToggleCategory(category.slug)}
            />
            <span>{category.name}</span>
          </label>
        ))}
        {categoriesError ? <p className="error-text">Không tải được danh mục.</p> : null}
      </fieldset>

      <fieldset className="filter-group">
        <legend>Thương hiệu</legend>
        {brands.map((brand) => (
          <label key={brand.id} className="checkbox">
            <input
              type="checkbox"
              checked={state.brands.includes(brand.slug)}
              onChange={() => onToggleBrand(brand.slug)}
            />
            <span>{brand.name}</span>
          </label>
        ))}
        {brandsError ? <p className="error-text">Không tải được thương hiệu.</p> : null}
      </fieldset>

      {onPriceSubmit ? (
        <form className="filter-group" onSubmit={onPriceSubmit}>
          <fieldset>
            <legend>Khoảng giá (VNĐ)</legend>
            <div className="price-inputs">
              <label>
                <span className="visually-hidden">Giá thấp nhất</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  placeholder="Từ"
                  value={state.minPrice}
                  onChange={(event) => onMinPriceChange(event.target.value)}
                />
              </label>
              <label>
                <span className="visually-hidden">Giá cao nhất</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  placeholder="Đến"
                  value={state.maxPrice}
                  onChange={(event) => onMaxPriceChange(event.target.value)}
                />
              </label>
            </div>
            <button type="submit" className="button button--outline button--full">
              Áp dụng giá
            </button>
          </fieldset>
        </form>
      ) : (
        <fieldset className="filter-group">
          <legend>Khoảng giá (VNĐ)</legend>
          <div className="price-inputs">
            <label>
              <span className="visually-hidden">Giá thấp nhất</span>
              <input
                type="number"
                min={0}
                step={10000}
                placeholder="Từ"
                value={state.minPrice}
                onChange={(event) => onMinPriceChange(event.target.value)}
              />
            </label>
            <label>
              <span className="visually-hidden">Giá cao nhất</span>
              <input
                type="number"
                min={0}
                step={10000}
                placeholder="Đến"
                value={state.maxPrice}
                onChange={(event) => onMaxPriceChange(event.target.value)}
              />
            </label>
          </div>
        </fieldset>
      )}

      <fieldset className="filter-group">
        <legend>Tình trạng</legend>
        {AVAILABILITY_OPTIONS.map((option) => (
          <label key={option.value} className="checkbox">
            <input
              type="radio"
              name={radioName}
              checked={state.availability === option.value}
              onChange={() => onAvailabilityChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>
    </>
  );
}

export function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    keyword, page, sort, availability, selectedCategories, selectedBrands, selectedSkinTypes, minPrice, maxPrice,
  } = useMemo(() => parseProductParams(searchParams), [searchParams]);
  useDocumentMeta({
    title: keyword ? `Tìm kiếm "${keyword}" — Sản phẩm DRDO` : 'Tất cả sản phẩm — DRDO',
    description: keyword
      ? `Kết quả tìm kiếm "${keyword}" tại DRDO — mỹ phẩm chăm sóc da dịu lành từ thiên nhiên.`
      : 'Khám phá toàn bộ sản phẩm chăm sóc da dịu lành từ thiên nhiên tại DRDO: sữa rửa mặt, toner, serum, kem dưỡng chính hãng.',
    canonicalPath: '/products',
  });
  const [searchInput, setSearchInput] = useState(keyword);
  const [minPriceInput, setMinPriceInput] = useState(minPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(maxPrice);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<FilterState>({
    categories: selectedCategories,
    brands: selectedBrands,
    skinTypes: selectedSkinTypes,
    minPrice,
    maxPrice,
    availability,
  });

  useEffect(() => {
    setSearchInput(keyword);
  }, [keyword]);

  useEffect(() => {
    setMinPriceInput(minPrice);
    setMaxPriceInput(maxPrice);
  }, [minPrice, maxPrice]);

  function openMobileDrawer() {
    setDraftFilters({
      categories: selectedCategories,
      brands: selectedBrands,
      skinTypes: selectedSkinTypes,
      minPrice,
      maxPrice,
      availability,
    });
    setFiltersOpen(true);
  }

  const categories = useAsync<Category[]>(async () => (await fetchCategories()).data, []);
  const brands = useAsync<Brand[]>(async () => (await fetchBrands()).data, []);
  const products = useAsync<{ items: ProductListItem[]; meta: PageMeta }>(
    () =>
      fetchProducts({
        page,
        limit: 12,
        q: keyword || undefined,
        category: selectedCategories.join(',') || undefined,
        brand: selectedBrands.join(',') || undefined,
        skinTypes: selectedSkinTypes.join(',') || undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        availability,
        sort,
      }),
    [
      page,
      keyword,
      selectedCategories.join(','),
      selectedBrands.join(','),
      selectedSkinTypes.join(','),
      minPrice,
      maxPrice,
      availability,
      sort,
    ],
  );

  function updateParams(changes: Record<string, string | undefined>, resetPage = true) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === '') {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
    if (resetPage) {
      next.delete('page');
    }
    setSearchParams(next);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateParams({ q: searchInput.trim() || undefined });
  }

  function handlePriceSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateParams({ minPrice: minPriceInput, maxPrice: maxPriceInput });
  }

  function applyMobileFilters() {
    updateParams({
      category: draftFilters.categories.join(',') || undefined,
      brand: draftFilters.brands.join(',') || undefined,
      skinTypes: draftFilters.skinTypes.join(',') || undefined,
      minPrice: draftFilters.minPrice || undefined,
      maxPrice: draftFilters.maxPrice || undefined,
      availability: draftFilters.availability === 'all' ? undefined : draftFilters.availability,
    });
    setFiltersOpen(false);
  }

  function resetMobileFilters() {
    setDraftFilters({
      categories: [],
      brands: [],
      skinTypes: [],
      minPrice: '',
      maxPrice: '',
      availability: 'all',
    });
    clearFilters();
    setFiltersOpen(false);
  }

  function clearFilters(clearKeyword = false) {
    setMinPriceInput('');
    setMaxPriceInput('');
    if (clearKeyword) {
      setSearchInput('');
      setSearchParams(new URLSearchParams());
      return;
    }
    setSearchParams(keyword ? new URLSearchParams({ q: keyword }) : new URLSearchParams());
  }

  const hasActiveFilters =
    selectedCategories.length > 0 ||
    selectedBrands.length > 0 ||
    selectedSkinTypes.length > 0 ||
    Boolean(minPrice) ||
    Boolean(maxPrice) ||
    availability !== 'all';

  return (
    <PageContainer className="page catalog-layout">
      <div className="catalog-toolbar">
        <button
          type="button"
          className="button button--outline filters-toggle"
          aria-expanded={filtersOpen}
          onClick={openMobileDrawer}
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" width="16" height="16">
            <path d="M4 6h16M7 12h10m-7 6h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          Bộ lọc
        </button>
      </div>

      <aside className="filters" aria-label="Bộ lọc sản phẩm">
        <div className="filters__header">
          <h2>Bộ lọc</h2>
          {hasActiveFilters ? (
            <button type="button" className="link-button" onClick={() => clearFilters()}>
              Xoá bộ lọc
            </button>
          ) : null}
        </div>
        <FilterFields
          categories={categories.data ?? []}
          categoriesError={categories.status === 'error'}
          brands={brands.data ?? []}
          brandsError={brands.status === 'error'}
          state={{
            categories: selectedCategories,
            brands: selectedBrands,
            skinTypes: selectedSkinTypes,
            minPrice: minPriceInput,
            maxPrice: maxPriceInput,
            availability,
          }}
          radioName="availability-desktop"
          onToggleCategory={(slug) =>
            updateParams({ category: toggleValue(selectedCategories, slug).join(',') })
          }
          onToggleBrand={(slug) =>
            updateParams({ brand: toggleValue(selectedBrands, slug).join(',') })
          }
          onToggleSkinType={(skinType) =>
            updateParams({ skinTypes: toggleValue(selectedSkinTypes, skinType).join(',') })
          }
          onMinPriceChange={setMinPriceInput}
          onMaxPriceChange={setMaxPriceInput}
          onAvailabilityChange={(value) =>
            updateParams({ availability: value === 'all' ? undefined : value })
          }
          onPriceSubmit={handlePriceSubmit}
        />
      </aside>

      <Drawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Bộ lọc sản phẩm"
        side="left"
      >
        <FilterFields
          categories={categories.data ?? []}
          categoriesError={categories.status === 'error'}
          brands={brands.data ?? []}
          brandsError={brands.status === 'error'}
          state={draftFilters}
          radioName="availability-mobile"
          onToggleCategory={(slug) =>
            setDraftFilters((prev) => ({ ...prev, categories: toggleValue(prev.categories, slug) }))
          }
          onToggleBrand={(slug) =>
            setDraftFilters((prev) => ({ ...prev, brands: toggleValue(prev.brands, slug) }))
          }
          onToggleSkinType={(skinType) =>
            setDraftFilters((prev) => ({ ...prev, skinTypes: toggleValue(prev.skinTypes, skinType) }))
          }
          onMinPriceChange={(value) => setDraftFilters((prev) => ({ ...prev, minPrice: value }))}
          onMaxPriceChange={(value) => setDraftFilters((prev) => ({ ...prev, maxPrice: value }))}
          onAvailabilityChange={(value) => setDraftFilters((prev) => ({ ...prev, availability: value }))}
        />
        <div className="drawer-filter-actions">
          <button type="button" className="button button--outline" onClick={resetMobileFilters}>
            Đặt lại
          </button>
          <button type="button" className="button button--primary" onClick={applyMobileFilters}>
            Áp dụng
          </button>
        </div>
      </Drawer>

      <section className="catalog-results">
        <div className="catalog-results__header">
          <div>
            <h1>{keyword ? `Kết quả cho “${keyword}”` : 'Tất cả sản phẩm'}</h1>
            {products.data ? (
              <p className="muted">{products.data.meta.total} sản phẩm</p>
            ) : products.status === 'loading' ? (
              <p className="muted">Đang tải…</p>
            ) : null}
          </div>
          <div className="catalog-controls">
            <form className="catalog-search" onSubmit={handleSearchSubmit}>
              <label htmlFor="catalog-search-input" className="visually-hidden">
                Tìm kiếm sản phẩm
              </label>
              <input
                id="catalog-search-input"
                type="search"
                placeholder="Tìm tên, mô tả, SKU..."
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
              <button type="submit" className="button button--outline">
                Tìm
              </button>
            </form>
            <label className="sort-control">
              <span>Sắp xếp</span>
              <select value={sort} onChange={(event) => updateParams({ sort: event.target.value })}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {products.status === 'loading' ? <LoadingGrid /> : null}

        {products.status === 'error' ? (
          <StateBlock
            title="Không tải được danh sách sản phẩm"
            description={products.error?.message}
            actionLabel="Thử lại"
            onAction={products.reload}
          />
        ) : null}

        {products.status === 'success' && products.data && products.data.items.length === 0 ? (
          <StateBlock
            title="Không tìm thấy sản phẩm phù hợp"
            description="Thử bỏ bớt bộ lọc hoặc tìm với từ khoá khác."
            actionLabel={hasActiveFilters || keyword ? 'Xoá bộ lọc' : undefined}
            onAction={hasActiveFilters || keyword ? () => clearFilters(true) : undefined}
          />
        ) : null}

        {products.status === 'success' && products.data && products.data.items.length > 0 ? (
          <>
            <ProductGrid products={products.data.items} />
            <Pagination
              meta={products.data.meta}
              onPageChange={(nextPage) => {
                updateParams({ page: String(nextPage) }, false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </>
        ) : null}
      </section>
    </PageContainer>
  );
}
