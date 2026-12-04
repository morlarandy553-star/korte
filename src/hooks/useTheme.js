import { useCallback, useSyncExternalStore } from 'react';

export const THEME_STORAGE_KEY = 'korte_theme_preference';
export const VALID_THEMES = ['light', 'dark', 'system'];
const DEFAULT_THEME = 'system';
const MEDIA_QUERY = '(prefers-color-scheme: dark)';

function isValidTheme(value) {
  return VALID_THEMES.includes(value);
}

function getSystemTheme() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia(MEDIA_QUERY).matches ? 'dark' : 'light';
}

function readStoredPreference() {
  if (typeof window === 'undefined') {
    return DEFAULT_THEME;
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidTheme(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function resolveTheme(preference) {
  return preference === 'system' ? getSystemTheme() : preference;
}

function applyThemeToDocument(resolvedTheme) {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolvedTheme;
  }
}

const initialTheme = readStoredPreference();
let currentState = {
  theme: initialTheme,
  resolvedTheme: resolveTheme(initialTheme),
};

applyThemeToDocument(currentState.resolvedTheme);

const listeners = new Set();
let teardownGlobalListeners = null;

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function commitThemeState(nextTheme, { persist = true } = {}) {
  const normalizedTheme = isValidTheme(nextTheme) ? nextTheme : DEFAULT_THEME;

  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalizedTheme);
    } catch {
      // Ignora errores de almacenamiento restringido manteniendo el estado en memoria.
    }
  }

  const nextResolved = resolveTheme(normalizedTheme);
  applyThemeToDocument(nextResolved);

  if (
    normalizedTheme !== currentState.theme ||
    nextResolved !== currentState.resolvedTheme
  ) {
    currentState = {
      theme: normalizedTheme,
      resolvedTheme: nextResolved,
    };
    notifyListeners();
  }
}

function attachGlobalListeners() {
  if (typeof window === 'undefined' || teardownGlobalListeners) {
    return;
  }

  const mediaQueryList =
    typeof window.matchMedia === 'function' ? window.matchMedia(MEDIA_QUERY) : null;

  const handleSystemChange = () => {
    if (currentState.theme === 'system') {
      commitThemeState('system', { persist: false });
    }
  };

  const handleStorageChange = (event) => {
    if (event.storageArea && event.storageArea !== window.localStorage) {
      return;
    }
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      commitThemeState(readStoredPreference(), { persist: false });
    }
  };

  if (mediaQueryList) {
    if (typeof mediaQueryList.addEventListener === 'function') {
      mediaQueryList.addEventListener('change', handleSystemChange);
    } else if (typeof mediaQueryList.addListener === 'function') {
      mediaQueryList.addListener(handleSystemChange);
    }
  }

  window.addEventListener('storage', handleStorageChange);

  teardownGlobalListeners = () => {
    if (mediaQueryList) {
      if (typeof mediaQueryList.removeEventListener === 'function') {
        mediaQueryList.removeEventListener('change', handleSystemChange);
      } else if (typeof mediaQueryList.removeListener === 'function') {
        mediaQueryList.removeListener(handleSystemChange);
      }
    }
    window.removeEventListener('storage', handleStorageChange);
    teardownGlobalListeners = null;
  };
}

function subscribe(listener) {
  listeners.add(listener);
  if (listeners.size === 1) {
    attachGlobalListeners();
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && teardownGlobalListeners) {
      teardownGlobalListeners();
    }
  };
}

function getSnapshot() {
  return currentState;
}

/**
 * Hook para leer y actualizar la preferencia de tema ('light' | 'dark' | 'system').
 * Sincroniza localStorage, cambios del sistema operativo y document.documentElement.dataset.theme.
 */
export function useTheme() {
  const { theme, resolvedTheme } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );

  const setTheme = useCallback((nextTheme) => {
    if (!isValidTheme(nextTheme)) {
      return;
    }
    commitThemeState(nextTheme, { persist: true });
  }, []);

  return {
    theme,
    resolvedTheme,
    setTheme,
  };
}
