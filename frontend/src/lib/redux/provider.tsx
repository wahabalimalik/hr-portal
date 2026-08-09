'use client';

import { Provider } from 'react-redux';
import { store } from './store';
import { useEffect } from 'react';
import { initializeTheme } from './slices/themeSlice';
import { initializeLanguage } from './slices/languageSlice';
import { setFeatures } from './slices/featuresSlice';
import { setUser, setLoading, logout, setCompany } from './slices/authSlice';
import { setMenus, clearMenus } from './slices/menusSlice';
import { api } from '@/lib/api';
import Cookies from 'js-cookie';

function AppInitializer({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    store.dispatch(initializeTheme());
    store.dispatch(initializeLanguage());

    const loadMenus = async () => {
      try {
        const res = await api.getMyMenus();
        store.dispatch(
          setMenus({ menus: res.menus, is_superuser: res.is_superuser }),
        );
      } catch (error) {
        console.error('Failed to load menus:', error);
        store.dispatch(clearMenus());
      }
    };

    const validateSession = async () => {
      const sessionData = Cookies.get('session');
      if (sessionData) {
        try {
          const user = JSON.parse(sessionData);
          await api.healthCheck();
          store.dispatch(setUser(user));
          await loadMenus();
        } catch (error) {
          console.error('Session validation failed:', error);
          Cookies.remove('session', { path: '/' });
          Cookies.remove('session_token', { path: '/' });
          store.dispatch(logout());
          store.dispatch(clearMenus());
          store.dispatch(setLoading(false));
        }
      } else {
        store.dispatch(setLoading(false));
      }
    };
    validateSession();

    const loadFeatures = async () => {
      try {
        const features = await api.getFeatures();
        store.dispatch(setFeatures(features));
      } catch (error) {
        console.error('Failed to load features:', error);
      }
    };
    loadFeatures();

    const loadCompany = async () => {
      try {
        const company = await api.getCompany();
        store.dispatch(setCompany(company));
      } catch (error) {
        console.error('Failed to load company:', error);
      }
    };
    loadCompany();
  }, []);

  return <>{children}</>;
}

export function ReduxProvider({ children }: { children: React.ReactNode }) {
  return (
    <Provider store={store}>
      <AppInitializer>{children}</AppInitializer>
    </Provider>
  );
}
