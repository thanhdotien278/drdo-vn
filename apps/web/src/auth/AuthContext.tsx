import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  loginAccount,
  logoutAccount,
  refreshAuthSession,
  registerAccount,
  updateProfile as updateProfileApi,
  type RegisterInput,
  type UpdateProfileInput,
} from '../api/auth';
import { clearAuthToken, onAuthSessionLost, setAuthToken } from '../api/client';
import type { AuthUser } from '../types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  /** 'loading' until the HttpOnly refresh cookie has been checked against /auth/refresh. */
  status: 'loading' | 'ready';
  login: (input: { email: string; password: string }) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Saves name/phone via PATCH /auth/me and updates the session user. */
  updateProfile: (input: UpdateProfileInput) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');

  useEffect(() => {
    return onAuthSessionLost(() => {
      setUser(null);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    refreshAuthSession()
      .then(({ data }) => {
        if (!cancelled) {
          setAuthToken(data.token);
          setUser(data.user);
        }
      })
      .catch(() => {
        clearAuthToken();
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (input: { email: string; password: string }) => {
    const { data } = await loginAccount(input);
    setAuthToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const { data } = await registerAccount(input);
    setAuthToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } catch {
      // Clear local state even if the network call fails.
    }
    clearAuthToken();
    setUser(null);
  }, []);

  const updateProfile = useCallback(async (input: UpdateProfileInput) => {
    const { data } = await updateProfileApi(input);
    setUser(data.user);
    return data.user;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, login, register, logout, updateProfile }),
    [user, status, login, register, logout, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
