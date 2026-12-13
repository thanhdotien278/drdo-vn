import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { addCartItem, fetchCart } from '../api/cart';
import { useAuth } from '../auth/AuthContext';
import type { Cart } from '../types/commerce';
import { guestCart, mergeGuestCart as mergeEntries } from './guestCart';

interface CartContextValue {
  cart: Cart | null;
  /** 'loading' while the first cart fetch for the signed-in customer runs. */
  status: 'loading' | 'ready';
  itemCount: number;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  /** Replaces local state with a cart returned by a mutation response. */
  setCart: (cart: Cart) => void;
  refresh: () => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, status: authStatus } = useAuth();
  const isCustomer = Boolean(user?.roles.includes('customer'));

  const [storedCart, setCartState] = useState<Cart | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready'>('ready');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const userId = user?.id;
  const [cartOwner, setCartOwner] = useState(userId);
  const cart = cartOwner === userId ? storedCart : null;
  const ownerRef = useRef(userId);
  const requestIdRef = useRef(0);
  const mergeRef = useRef(Promise.resolve());

  const refresh = useCallback(async () => {
    if (ownerRef.current !== userId) return;
    const requestId = ++requestIdRef.current;
    try {
      const next = isCustomer ? (await fetchCart()).data : userId ? null : guestCart();
      if (requestId === requestIdRef.current) setCartState(next);
    } catch {
      if (requestId === requestIdRef.current) setCartState(null);
    } finally {
      if (requestId === requestIdRef.current) setStatus('ready');
    }
  }, [isCustomer, userId]);

  useLayoutEffect(() => {
    ownerRef.current = userId;
    setCartOwner(userId);
    const requestId = ++requestIdRef.current;
    if (authStatus === 'loading') return;
    setCartState(null);
    if (!isCustomer) {
      void refresh();
      return;
    }
    setStatus('loading');
    // Serialize guest storage updates and never replay remaining entries as another user.
    mergeRef.current = mergeRef.current.then(async () => {
      if (requestId !== requestIdRef.current) return;
      try {
        await mergeEntries(async (product, qty) => {
          if (ownerRef.current !== userId) throw new Error('Phiên đăng nhập đã thay đổi');
          return addCartItem(product, qty, undefined, true);
        });
      } catch {
        // Storage may be unavailable. Still load the authenticated cart.
      }
      if (requestId === requestIdRef.current) void refresh();
    });
  }, [authStatus, isCustomer, userId, refresh]);

  const setCart = useCallback((next: Cart) => {
    if (ownerRef.current === userId && (!userId || isCustomer)) setCartState(next);
  }, [userId, isCustomer]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      status,
      itemCount: cart?.itemCount ?? 0,
      drawerOpen,
      openDrawer,
      closeDrawer,
      setCart,
      refresh,
    }),
    [cart, status, drawerOpen, openDrawer, closeDrawer, setCart, refresh],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within CartProvider');
  }
  return context;
}
