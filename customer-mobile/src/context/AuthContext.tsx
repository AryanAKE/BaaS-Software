/**
 * BaaS Customer Mobile — Authentication Context & Provider
 * Manages authenticated user session, token lifecycle, and routing triggers.
 */
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { router } from 'expo-router';
import {
  authApi,
  customerApi,
  setAuthExpiredHandler,
} from '../services/api';
import {
  getAccessToken,
  saveTokens,
  clearTokens,
  saveUserProfile,
  getUserProfile,
} from '../services/storage';
import { User, LoginPayload, RegisterPayload } from '../types/api';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore
    } finally {
      setUser(null);
      await clearTokens();
      router.replace('/(auth)/login');
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const profile = await customerApi.getProfile();
      setUser(profile);
      await saveUserProfile(profile);
    } catch (err) {
      console.warn('Failed to refresh profile:', err);
    }
  }, []);

  // Initialize session on mount
  useEffect(() => {
    let isMounted = true;

    async function checkAuthSession() {
      try {
        const token = await getAccessToken();
        if (!token) {
          if (isMounted) {
            setUser(null);
            setIsLoading(false);
          }
          return;
        }

        // Token exists — restore cached profile first for fast UI render
        const cachedUser = await getUserProfile();
        if (cachedUser && isMounted) {
          setUser(cachedUser);
        }

        // Fetch fresh profile from backend
        try {
          const freshUser = await customerApi.getProfile();
          if (isMounted) {
            setUser(freshUser);
            await saveUserProfile(freshUser);
          }
        } catch {
          // If network failed but cached user exists, keep cached user
          if (!cachedUser && isMounted) {
            await logout();
          }
        }
      } catch {
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    checkAuthSession();

    // Register token expiration listener
    setAuthExpiredHandler(() => {
      logout();
    });

    return () => {
      isMounted = false;
    };
  }, [logout]);

  const login = async (payload: LoginPayload) => {
    setIsLoading(true);
    try {
      const tokens = await authApi.login(payload);
      await saveTokens(tokens.access_token, tokens.refresh_token);
      const profile = await customerApi.getProfile();
      setUser(profile);
      await saveUserProfile(profile);
      router.replace('/(tabs)');
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (payload: RegisterPayload) => {
    setIsLoading(true);
    try {
      const tokens = await authApi.register(payload);
      await saveTokens(tokens.access_token, tokens.refresh_token);
      const profile = await customerApi.getProfile();
      setUser(profile);
      await saveUserProfile(profile);
      router.replace('/(tabs)');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
