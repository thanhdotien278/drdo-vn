import { useEffect } from 'react';

const DEFAULT_DESCRIPTION =
  'DRDO — chăm sóc da dịu lành từ thiên nhiên: toner trà xanh, serum, kem dưỡng rau má với thành phần lành tính, an toàn cho mọi loại da.';
const DEFAULT_IMAGE_PATH = '/brand/proposals/01-botanical-editorial/logo-mark.png';

export interface DocumentMetaOptions {
  title: string;
  description?: string;
  image?: string;
  canonicalPath?: string;
  type?: 'website' | 'product';
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let element = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attr, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function upsertLink(rel: string, href: string): void {
  let element = document.head.querySelector(`link[rel="${rel}"]`);
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', rel);
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

function toAbsoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${window.location.origin}${normalized}`;
}

export function useDocumentMeta({
  title,
  description,
  image,
  canonicalPath,
  type = 'website',
}: DocumentMetaOptions): void {
  useEffect(() => {
    const resolvedDescription = description?.trim() || DEFAULT_DESCRIPTION;
    const resolvedCanonical = canonicalPath
      ? toAbsoluteUrl(canonicalPath)
      : `${window.location.origin}${window.location.pathname}`;
    const resolvedImage = toAbsoluteUrl(image?.trim() || DEFAULT_IMAGE_PATH);

    document.title = title;
    upsertMeta('name', 'description', resolvedDescription);
    upsertLink('canonical', resolvedCanonical);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', resolvedDescription);
    upsertMeta('property', 'og:image', resolvedImage);
    upsertMeta('property', 'og:url', resolvedCanonical);
    upsertMeta('property', 'og:type', type);
  }, [title, description, image, canonicalPath, type]);
}
