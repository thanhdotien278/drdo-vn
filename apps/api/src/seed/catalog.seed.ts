import { access } from 'node:fs/promises';
import path from 'node:path';
import { BrandModel } from '../models/Brand.js';
import { CategoryModel } from '../models/Category.js';
import { ProductModel } from '../models/Product.js';
import { publicUploadUrl, uploadsDir } from '../utils/uploads.js';
import { seedBrands, seedCategories, seedProducts } from './catalog.data.js';
import { writePlaceholderImage } from './productImage.js';

export async function seedCatalog(): Promise<string> {
  const categories = await Promise.all(
    seedCategories.map((category) =>
      CategoryModel.findOneAndUpdate(
        { slug: category.slug },
        { $set: { ...category, isActive: true, isDeleted: false } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).exec(),
    ),
  );

  const brands = await Promise.all(
    seedBrands.map((brand) =>
      BrandModel.findOneAndUpdate(
        { slug: brand.slug },
        { $set: { ...brand, isActive: true, isDeleted: false } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).exec(),
    ),
  );

  const categoryIdBySlug = new Map(categories.map((category) => [category.slug, category._id]));
  const brandIdBySlug = new Map(brands.map((brand) => [brand.slug, brand._id]));

  const uploadsProductsDir = uploadsDir('products');

  for (const item of seedProducts) {
    const categoryId = categoryIdBySlug.get(item.categorySlug);
    const brandId = brandIdBySlug.get(item.brandSlug);
    if (!categoryId || !brandId) {
      throw new Error(`Seed product ${item.slug} references an unknown category or brand`);
    }

    const brandName = seedBrands.find((brand) => brand.slug === item.brandSlug)?.name ?? '';
    const images = await Promise.all(
      [0, 1].map(async (variant) => {
        // Prefer real product photos when they exist on disk; fall back to a
        // generated SVG placeholder so the catalog still renders.
        let fileName = `${item.slug}-${variant + 1}.png`;
        try {
          await access(path.join(uploadsProductsDir, fileName));
        } catch {
          fileName = `${item.slug}-${variant + 1}.svg`;
          try {
            await access(path.join(uploadsProductsDir, fileName));
          } catch {
            await writePlaceholderImage(uploadsProductsDir, {
              fileName,
              title: item.name,
              subtitle: `${brandName} • ${item.volume}`,
              colors: item.colors,
              variant,
            });
          }
        }
        return {
          url: publicUploadUrl('products', fileName),
          alt: item.name,
          isPrimary: variant === 0,
        };
      }),
    );

    const variants = (
      item.variants ?? [
        {
          sku: item.sku,
          label: item.volume || 'Mặc định',
          price: item.price,
          salePrice: item.salePrice,
          stockOnHand: item.stockOnHand,
          stockReserved: item.stockReserved,
          lowStockThreshold: 5,
          isActive: true,
        },
      ]
    ).map((variant, index) => ({
      sku: variant.sku,
      label: variant.label,
      price: variant.price,
      salePrice: variant.salePrice,
      stockOnHand: variant.stockOnHand,
      stockReserved: variant.stockReserved ?? 0,
      lowStockThreshold: variant.lowStockThreshold ?? 5,
      imageUrl: images[0]?.url ?? '',
      isActive: variant.isActive ?? true,
      displayOrder: index,
    }));

    const existing = await ProductModel.findOne({ slug: item.slug }).exec();
    if (existing) {
      existing.name = item.name;
      existing.sku = variants[0].sku;
      existing.shortDescription = item.shortDescription;
      existing.description = item.description;
      existing.ingredients = item.ingredients;
      existing.benefits = item.benefits;
      existing.usageInstructions = item.usageInstructions;
      existing.volume = item.volume;
      existing.skinTypes = item.skinTypes;
      existing.price = variants[0].price;
      existing.salePrice = variants[0].salePrice;
      existing.set('images', images);
      existing.category = categoryId;
      existing.brand = brandId;
      existing.set('variants', variants);
      existing.soldCount = item.soldCount;
      existing.ratingAverage = item.ratingAverage;
      existing.ratingCount = item.ratingCount;
      existing.isActive = item.isActive;
      existing.isDeleted = false;
      await existing.save();
    } else {
      await ProductModel.create({
        name: item.name,
        slug: item.slug,
        sku: variants[0].sku,
        shortDescription: item.shortDescription,
        description: item.description,
        ingredients: item.ingredients,
        benefits: item.benefits,
        usageInstructions: item.usageInstructions,
        volume: item.volume,
        skinTypes: item.skinTypes,
        price: variants[0].price,
        salePrice: variants[0].salePrice,
        images,
        category: categoryId,
        brand: brandId,
        variants,
        soldCount: item.soldCount,
        ratingAverage: item.ratingAverage,
        ratingCount: item.ratingCount,
        isActive: item.isActive,
      });
    }
  }

  return `${categories.length} categories, ${brands.length} brands, ${seedProducts.length} products`;
}
