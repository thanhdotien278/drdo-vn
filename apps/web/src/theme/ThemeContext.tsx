import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { fetchShopTheme, updateShopTheme, type ShopThemeSetting } from '../api/settings';
import {
  applyThemeToDocument,
  isShopThemeId,
  readCachedTheme,
  type ShopThemeId,
} from './themes';

interface ThemeContextValue {
  savedTheme: ShopThemeId;
  activeTheme: ShopThemeId;
  previewTheme: ShopThemeId | null;
  updatedAt: string | null;
  loading: boolean;
  setPreviewTheme: (theme: ShopThemeId | null) => void;
  saveTheme: (theme: ShopThemeId) => Promise<ShopThemeSetting>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [savedTheme, setSavedTheme] = useState<ShopThemeId>(() => readCachedTheme());
  const [previewTheme, setPreviewTheme] = useState<ShopThemeId | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const activeTheme = previewTheme ?? savedTheme;

  useEffect(() => {
    applyThemeToDocument(activeTheme, { persistCache: previewTheme === null });
  }, [activeTheme, previewTheme]);

  useEffect(() => {
    let active = true;
    fetchShopTheme()
      .then((res) => {
        if (!active) return;
        const remoteTheme = res.data.theme;
        if (isShopThemeId(remoteTheme)) {
          setSavedTheme(remoteTheme);
        }
        setUpdatedAt(res.data.updatedAt);
      })
      .catch(() => {
        // Keep cached/default theme when offline or server unavailable.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveTheme = useCallback(async (nextTheme: ShopThemeId) => {
    const res = await updateShopTheme(nextTheme);
    setSavedTheme(res.data.theme);
    setUpdatedAt(res.data.updatedAt);
    setPreviewTheme(null);
    applyThemeToDocument(res.data.theme, { persistCache: true });
    return res.data;
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      savedTheme,
      activeTheme,
      previewTheme,
      updatedAt,
      loading,
      setPreviewTheme,
      saveTheme,
    }),
    [savedTheme, activeTheme, previewTheme, updatedAt, loading, saveTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme phải dùng bên trong ThemeProvider');
  }
  return ctx;
}
