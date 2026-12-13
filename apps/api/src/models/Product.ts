import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

const productImageSchema = new Schema(
  {
    url: { type: String, required: true },
    alt: { type: String, default: '' },
    isPrimary: { type: Boolean, default: false },
  },
  { _id: false },
);

const productVariantSchema = new Schema(
  {
    sku: { type: String, required: true, trim: true, uppercase: true },
    label: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    salePrice: { type: Number, default: null, min: 0 },
    effectivePrice: { type: Number, default: 0, min: 0 },
    stockOnHand: { type: Number, required: true, min: 0, default: 0 },
    stockReserved: { type: Number, required: true, min: 0, default: 0 },
    availableStock: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    imageUrl: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
  },
  { _id: true },
);

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    sku: { type: String, required: true, unique: true, trim: true, uppercase: true },
    shortDescription: { type: String, default: '' },
    description: { type: String, default: '' },
    ingredients: { type: String, default: '' },
    benefits: { type: [String], default: [] },
    usageInstructions: { type: String, default: '' },
    volume: { type: String, default: '' },
    skinTypes: { type: [String], default: [] },
    price: { type: Number, required: true, min: 0 },
    salePrice: { type: Number, default: null, min: 0 },
    images: { type: [productImageSchema], default: [] },
    variants: { type: [productVariantSchema], default: [] },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    brand: { type: Schema.Types.ObjectId, ref: 'Brand', required: true, index: true },
    stockOnHand: { type: Number, required: true, min: 0, default: 0 },
    stockReserved: { type: Number, required: true, min: 0, default: 0 },
    availableStock: { type: Number, default: 0, min: 0, index: true },
    effectivePrice: { type: Number, default: 0, min: 0, index: true },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    soldCount: { type: Number, default: 0, min: 0 },
    ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

function computeEffectivePrice(price: number, salePrice: number | null | undefined): number {
  const normalizedSale = typeof salePrice === 'number' ? salePrice : null;
  return normalizedSale !== null && normalizedSale > 0 && normalizedSale < price
    ? normalizedSale
    : price;
}

productSchema.pre('validate', function syncDerivedFields(next) {
  // Backward compatibility: callers that predate variants[] only pass
  // top-level sku/price/stockOnHand. Synthesize 1 default variant so all
  // products consistently carry at least 1 variant.
  if (!Array.isArray(this.variants) || this.variants.length === 0) {
    this.variants = [
      {
        sku: this.sku,
        label: (this.volume && this.volume.trim()) || 'Mặc định',
        price: this.price ?? 0,
        salePrice: typeof this.salePrice === 'number' ? this.salePrice : null,
        effectivePrice: 0,
        stockOnHand: this.stockOnHand ?? 0,
        stockReserved: this.stockReserved ?? 0,
        availableStock: 0,
        lowStockThreshold: this.lowStockThreshold ?? 5,
        imageUrl: this.images?.[0]?.url ?? '',
        isActive: true,
        displayOrder: 0,
      },
    ] as unknown as typeof this.variants;
  }

  // Backward compatibility: if a legacy caller mutated top-level fields on a
  // single-variant document and called `.save()` without touching `variants`,
  // propagate those changes into `variants[0]` before syncing back.
  if (!this.isNew && this.variants.length === 1 && !this.isModified('variants')) {
    const first = this.variants[0];
    if (this.isModified('sku')) first.sku = this.sku;
    if (this.isModified('price')) first.price = this.price;
    if (this.isModified('salePrice')) {
      first.salePrice = typeof this.salePrice === 'number' ? this.salePrice : null;
    }
    if (this.isModified('stockOnHand')) first.stockOnHand = this.stockOnHand;
    if (this.isModified('stockReserved')) first.stockReserved = this.stockReserved;
    if (this.isModified('lowStockThreshold')) first.lowStockThreshold = this.lowStockThreshold;
  }

  const ids = new Set(this.variants.map((variant) => String(variant._id)));
  if (ids.size !== this.variants.length) {
    this.invalidate('variants', 'ID biến thể bị trùng');
  }

  for (const variant of this.variants) {
    variant.salePrice = typeof variant.salePrice === 'number' ? variant.salePrice : null;
    variant.effectivePrice = computeEffectivePrice(variant.price ?? 0, variant.salePrice);
    variant.availableStock = Math.max(
      0,
      (variant.stockOnHand ?? 0) - (variant.stockReserved ?? 0),
    );
  }

  // Sync top-level representative fields from active variants (or all variants
  // if none are active) so un-migrated modules (cart, orders, inventory,
  // dashboard, wishlist) continue to read accurate totals and prices.
  const activeVariants = this.variants.filter((variant) => variant.isActive !== false);
  const sourceVariants = activeVariants.length > 0 ? activeVariants : this.variants;
  const sortedByPrice = [...sourceVariants].sort(
    (a, b) => (a.effectivePrice ?? a.price) - (b.effectivePrice ?? b.price),
  );
  const representative = sortedByPrice[0];

  if (representative) {
    this.sku = sourceVariants[0].sku;
    this.price = representative.price;
    this.salePrice = representative.salePrice;
    this.effectivePrice = representative.effectivePrice;
    this.lowStockThreshold = Math.min(
      ...sourceVariants.map((variant) => variant.lowStockThreshold ?? 5),
    );
  }

  // Inactive variants retain their reservations but contribute no sellable inventory.
  this.stockOnHand = activeVariants.reduce((sum, variant) => sum + (variant.stockOnHand ?? 0), 0);
  this.stockReserved = activeVariants.reduce(
    (sum, variant) => sum + (variant.stockReserved ?? 0),
    0,
  );
  this.availableStock = activeVariants.reduce(
    (sum, variant) => sum + (variant.availableStock ?? 0),
    0,
  );

  next();
});

productSchema.index({ createdAt: -1 });
productSchema.index({ soldCount: -1 });
productSchema.index({ 'variants.sku': 1 }, { unique: true, sparse: true });

export type Product = InferSchemaType<typeof productSchema>;
export type ProductVariant = Product['variants'][number];
export type ProductDocument = HydratedDocument<Product>;
export const ProductModel = model('Product', productSchema);

export interface ProductDerived {
  effectivePrice: number;
  availableStock: number;
  inStock: boolean;
}

/** Thumbnail source — the flagged primary image, else the first one. */
export function primaryImage(
  product: Pick<Product, 'images'>,
): Product['images'][number] | undefined {
  return product.images.find((image) => image.isPrimary) ?? product.images[0];
}

/**
 * Reads the persisted derived fields maintained by `syncDerivedFields` and
 * `inventory.ts`, falling back to the base fields for documents that predate them.
 */
export function productDerived(
  product: Pick<Product, 'price' | 'effectivePrice' | 'availableStock' | 'stockOnHand' | 'stockReserved'>,
): ProductDerived {
  const availableStock =
    product.availableStock ?? Math.max(0, product.stockOnHand - product.stockReserved);
  return {
    effectivePrice: product.effectivePrice ?? product.price,
    availableStock,
    inStock: availableStock > 0,
  };
}
