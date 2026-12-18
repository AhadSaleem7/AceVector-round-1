import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthResponse, LoginInput, RegisterInput, UserDto } from '@acevector/shared';
import { apiRequest, getStoredToken, setStoredToken } from '../api/client';

export interface AuthContextValue {
  user: UserDto | null;
  loading: boolean;
  error: string | null;
  login: (input: LoginInput) => Promise<UserDto>;
  register: (input: RegisterInput) => Promise<UserDto>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  initialUser,
  skipInitialFetch = false,
}: {
  children: ReactNode;
  initialUser?: UserDto | null;
  skipInitialFetch?: boolean;
}) {
  const [user, setUser] = useState<UserDto | null>(initialUser ?? null);
  const [loading, setLoading] = useState<boolean>(
    !skipInitialFetch && initialUser === undefined && Boolean(getStoredToken()),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (skipInitialFetch || initialUser !== undefined) return;
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    apiRequest<{ user: UserDto }>('/api/auth/me')
      .then((res) => {
        if (!cancelled) {
          setUser(res.user);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStoredToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [initialUser, skipInitialFetch]);

  const login = useCallback(async (input: LoginInput): Promise<UserDto> => {
    setError(null);
    const res = await apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (input: RegisterInput): Promise<UserDto> => {
    setError(null);
    const res = await apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, error, login, register, logout }),
    [user, loading, error, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
