import { expect, type Page } from '@playwright/test';

export function attachErrorListeners(
  page: Page,
  options: { allowStatuses?: number[] } = {},
) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const allowed = options.allowStatuses ?? [401];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      const isAllowedStatus = allowed.some((code) => text.includes(`status of ${code}`));
      if (!isAllowedStatus) {
        consoleErrors.push(text);
      }
    }
  });

  return {
    assertNoErrors() {
      expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    },
  };
}

export async function checkBasicAccessibility(page: Page): Promise<void> {
  const issues = await page.evaluate(() => {
    const problems: string[] = [];

    function parseRgb(color: string): [number, number, number] | null {
      const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!match) return null;
      return [Number(match[1]), Number(match[2]), Number(match[3])];
    }

    function luminance([r, g, b]: [number, number, number]): number {
      const toLinear = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
    }

    function contrastRatio(fg: string, bg: string): number | null {
      const c1 = parseRgb(fg);
      const c2 = parseRgb(bg);
      if (!c1 || !c2) return null;
      const l1 = luminance(c1);
      const l2 = luminance(c2);
      const lighter = Math.max(l1, l2);
      const darker = Math.min(l1, l2);
      return (lighter + 0.05) / (darker + 0.05);
    }

    // 1. Visible images must have an alt attribute
    for (const img of document.querySelectorAll('img')) {
      const rect = img.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && !img.hasAttribute('alt')) {
        problems.push(`Image missing alt attribute: ${img.getAttribute('src') ?? '(no src)'}`);
      }
    }

    // 2. Visible form controls must have an accessible label
    for (const el of document.querySelectorAll('input, select, textarea')) {
      const input = el as HTMLInputElement;
      if (input.type === 'hidden' || input.disabled) continue;
      const rect = input.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const hasAria =
        Boolean(input.getAttribute('aria-label')?.trim()) ||
        Boolean(input.getAttribute('aria-labelledby')?.trim());
      const hasWrappingLabel = Boolean(input.closest('label'));
      const hasForLabel = Boolean(
        input.id && document.querySelector(`label[for="${CSS.escape(input.id)}"]`),
      );
      if (!hasAria && !hasWrappingLabel && !hasForLabel) {
        problems.push(`Form control missing label: ${input.tagName} name=${input.name} id=${input.id}`);
      }
    }

    // 3. Body text contrast against background must meet WCAG AA (4.5:1)
    const bodyStyle = getComputedStyle(document.body);
    const ratio = contrastRatio(bodyStyle.color, bodyStyle.backgroundColor);
    if (ratio !== null && ratio < 4.5) {
      problems.push(`Body contrast ratio too low: ${ratio.toFixed(2)}`);
    }

    return problems;
  });

  expect(issues, `Accessibility issues: ${issues.join('; ')}`).toEqual([]);

  // 4. Keyboard navigation: Tab moves focus to a visible interactive element with focus-visible indicator
  const firstFocusable = page
    .locator('a[href]:visible, button:not([disabled]):visible, input:not([disabled]):visible')
    .first();
  await firstFocusable.focus();
  await page.keyboard.press('Tab');
  const focusInfo = await page.evaluate(() => {
    const active = document.activeElement;
    if (!active || active === document.body) return null;
    const style = getComputedStyle(active);
    return {
      tag: active.tagName.toLowerCase(),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth || '0'),
      boxShadow: style.boxShadow,
    };
  });
  expect(focusInfo, 'Expected Tab key to move focus to an interactive element').not.toBeNull();
  const hasVisibleFocus =
    (focusInfo!.outlineStyle !== 'none' && focusInfo!.outlineWidth > 0) ||
    focusInfo!.boxShadow !== 'none';
  expect(hasVisibleFocus, `Expected visible focus indicator on ${focusInfo!.tag}`).toBe(true);
}

export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}
