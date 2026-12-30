import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {onAuthStateChanged} from 'firebase/auth';
import {apiRequest} from '../lib/api';
import {auth, signOutFirebase} from '../lib/firebase';
import {
  detectDefaultCurrency,
  detectDefaultLanguage,
  formatConvertedMoney,
  LANGUAGE_META,
  TRANSLATIONS,
  type CurrencyCode,
  type LanguageCode,
} from '../lib/i18n';
import {
  applyThemeToDom,
  getSavedTheme,
  THEME_STORAGE_KEY,
  type ThemeId,
} from '../lib/themes';
import type {PublicBootstrap, UserProfile} from '../types';

export type DashboardTab =
  | 'overview'
  | 'buy'
  | 'orders'
  | 'wallet'
  | 'deposit'
  | 'transactions'
  | 'api'
  | 'referrals'
  | 'tickets'
  | 'notifications'
  | 'settings';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  route: string;
  dashboardTab: DashboardTab;
  preselectedInventoryId: number | null;
  referralCode: string;
  clearReferralCode: () => void;
  navigate: (to: string, opts?: {tab?: DashboardTab; inventoryId?: number}) => void;
  setDashboardTab: (tab: DashboardTab) => void;
  bootstrap: PublicBootstrap | null;
  bootstrapLoading: boolean;
  refreshBootstrap: () => Promise<void>;
  token: string | null;
  user: UserProfile | null;
  authReady: boolean;
  setGoogleAuthInProgress: (active: boolean) => void;
  setSession: (token: string, user: UserProfile) => void;
  updateUser: (user: UserProfile) => void;
  refreshUser: () => Promise<void>;
  expireSession: () => void;
  logout: () => Promise<void>;
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  language: LanguageCode;
  setLanguage: (l: LanguageCode) => void;
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  t: (typeof TRANSLATIONS)['en'];
  formatMoney: (usdCents: number) => string;
  toasts: ToastItem[];
  pushToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({children}: {children: React.ReactNode}) {
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [dashboardTab, setDashboardTabState] = useState<DashboardTab>('buy');
  const [preselectedInventoryId, setPreselectedInventoryId] = useState<number | null>(null);
  const [referralCode, setReferralCode] = useState<string>(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get('ref') || '';
      return ref.trim().toUpperCase().slice(0, 32);
    } catch {
      return '';
    }
  });
  const [bootstrap, setBootstrap] = useState<PublicBootstrap | null>(null);
  const [bootstrapLoading, setBootstrapLoading] = useState<boolean>(true);
  // Bearer token kept strictly in React memory; HttpOnly session cookie persists login across reloads
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const tokenRef = useRef<string | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  const restoringGoogleRef = useRef(false);
  const googlePopupActiveRef = useRef(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>(() => detectDefaultCurrency());
  const [language, setLanguage] = useState<LanguageCode>(() => detectDefaultLanguage());
  const [theme, setThemeState] = useState<ThemeId>(() => {
    const initial = getSavedTheme();
    if (typeof document !== 'undefined') applyThemeToDom(initial);
    return initial;
  });

  const setTheme = useCallback((nextTheme: ThemeId) => {
    setThemeState(nextTheme);
    applyThemeToDom(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const setGoogleAuthInProgress = useCallback((active: boolean) => {
    googlePopupActiveRef.current = active;
  }, []);

  const clearReferralCode = useCallback(() => setReferralCode(''), []);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, {id, type, message}]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await apiRequest<PublicBootstrap>('/api/public/bootstrap');
      setBootstrap(data);
    } catch {
      // Keep previous bootstrap if transient error occurs
    } finally {
      setBootstrapLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

  // Restore active session from HttpOnly cookie first, then fall back to Firebase Google state
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiRequest<{user: UserProfile}>('/api/auth/me');
        if (!cancelled && data?.user) {
          setUser(data.user);
        }
      } catch {
        // Not logged in via session cookie yet
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Silently restore Google session on page reload ONLY after cookie check finishes and never during active popup login
  useEffect(() => {
    if (!authReady) return;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (
        !firebaseUser ||
        tokenRef.current ||
        userRef.current ||
        restoringGoogleRef.current ||
        googlePopupActiveRef.current
      ) {
        return;
      }
      restoringGoogleRef.current = true;
      try {
        const idToken = await firebaseUser.getIdToken();
        if (googlePopupActiveRef.current || tokenRef.current || userRef.current) return;
        const data = await apiRequest<{token: string; user: UserProfile}>('/api/auth/google', {
          method: 'POST',
          body: {idToken, referralCode: referralCode || undefined},
        });
        if (!tokenRef.current && !userRef.current && !googlePopupActiveRef.current) {
          setToken(data.token);
          setUser(data.user);
        }
      } catch {
        // Ignore silent restore failures (user can click Continue with Google)
      } finally {
        restoringGoogleRef.current = false;
      }
    });
    return () => unsubscribe();
  }, [authReady, referralCode]);

  useEffect(() => {
    const meta = LANGUAGE_META[language] || LANGUAGE_META.en;
    document.documentElement.lang = language;
    document.documentElement.dir = meta.dir;
  }, [language]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string, opts?: {tab?: DashboardTab; inventoryId?: number}) => {
    const [pathname, hash] = to.split('#');
    const cleanPath = pathname || '/';
    if (window.location.pathname !== cleanPath) {
      window.history.pushState({}, '', cleanPath);
    }
    setRoute(cleanPath);
    if (opts?.tab) {
      setDashboardTabState(opts.tab);
    }
    if (opts?.inventoryId !== undefined) {
      setPreselectedInventoryId(opts.inventoryId);
    }
    if (hash) {
      setTimeout(() => {
        const el = document.getElementById(hash);
        if (el) el.scrollIntoView({behavior: 'smooth', block: 'start'});
      }, 60);
    } else {
      window.scrollTo({top: 0, behavior: 'smooth'});
    }
  }, []);

  const setDashboardTab = useCallback((tab: DashboardTab) => {
    setDashboardTabState(tab);
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  const setSession = useCallback((newToken: string, newUser: UserProfile) => {
    setToken(newToken);
    setUser(newUser);
  }, []);

  const updateUser = useCallback((updated: UserProfile) => {
    setUser(updated);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token && !userRef.current) return;
    try {
      const data = await apiRequest<{user: UserProfile}>('/api/auth/me', {token});
      setUser(data.user);
    } catch {
      setToken(null);
      setUser(null);
    }
  }, [token]);

  const expiringRef = useRef(false);
  const expireSession = useCallback(() => {
    if (expiringRef.current) return;
    expiringRef.current = true;
    void apiRequest('/api/auth/logout', {method: 'POST', token}).catch(() => undefined);
    void signOutFirebase();
    setToken(null);
    setUser(null);
    setDashboardTabState('buy');
    navigate('/login');
    pushToast('info', 'Your session expired. Please sign in again.');
    setTimeout(() => {
      expiringRef.current = false;
    }, 1500);
  }, [token, navigate, pushToast]);

  const logout = useCallback(async () => {
    await apiRequest('/api/auth/logout', {method: 'POST', token}).catch(() => undefined);
    await signOutFirebase();
    setToken(null);
    setUser(null);
    setDashboardTabState('buy');
    navigate('/');
    pushToast('info', 'You have been signed out securely.');
  }, [token, navigate, pushToast]);

  const formatMoney = useCallback(
    (usdCents: number) => formatConvertedMoney(usdCents, currency, bootstrap?.currencyRates || {}),
    [currency, bootstrap?.currencyRates],
  );

  const t = TRANSLATIONS[language] || TRANSLATIONS.en;

  return (
    <AppContext.Provider
      value={{
        route,
        dashboardTab,
        preselectedInventoryId,
        referralCode,
        clearReferralCode,
        navigate,
        setDashboardTab,
        bootstrap,
        bootstrapLoading,
        refreshBootstrap,
        token,
        user,
        authReady,
        setGoogleAuthInProgress,
        setSession,
        updateUser,
        refreshUser,
        expireSession,
        logout,
        currency,
        setCurrency,
        language,
        setLanguage,
        theme,
        setTheme,
        t,
        formatMoney,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
