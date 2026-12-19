'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOutFirebase, signInWithGooglePopup } from './client';
import type { TranslationDictionary } from '@/lib/i18n/types';

export type AuthErrorCode = 'popup-closed' | 'popup-blocked' | 'generic' | null;

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authErrorCode: AuthErrorCode;
  signInWithGoogle: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authErrorCode, setAuthErrorCode] = useState<AuthErrorCode>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthErrorCode(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthErrorCode(null);
    try {
      await signInWithGooglePopup();
      return true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code ?? '')
          : '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setAuthErrorCode('popup-closed');
      } else if (code === 'auth/popup-blocked') {
        setAuthErrorCode('popup-blocked');
      } else {
        setAuthErrorCode('generic');
      }
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthErrorCode(null);
    await logOutFirebase();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authReady,
      authLoading,
      authErrorCode,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
    }),
    [
      user,
      authReady,
      authLoading,
      authErrorCode,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export function resolveAuthErrorMessage(
  code: AuthErrorCode,
  authDict: TranslationDictionary['auth'],
): string | null {
  if (!code) return null;
  if (code === 'popup-closed') return authDict.errPopupClosed;
  if (code === 'popup-blocked') return authDict.errPopupBlocked;
  return authDict.errGeneric;
}
