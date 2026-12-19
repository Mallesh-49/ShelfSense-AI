import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase.ts';
import type { UserProfileDTO } from '../shared/constants.ts';

interface AuthContextValue {
  user: User | null;
  profile: UserProfileDTO | null;
  loading: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfileState: (next: UserProfileDTO) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load household profile.');
      }
      const data = await res.json();
      setProfile(data.profile);
      setAuthError(null);
    } catch (err) {
      console.error('Failed to load profile:', err);
      setAuthError(err instanceof Error ? err.message : 'Unable to sync account.');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await loadProfile();
      } else {
        setProfile(null);
        setAuthError(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [loadProfile]);

  const signIn = useCallback(async () => {
    try {
      setAuthError(null);
      await signInWithGoogle();
    } catch (err: unknown) {
      console.error('Sign in failed:', err);
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: string }).code) : '';
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await logOut();
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        authError,
        signIn,
        signOutUser,
        refreshProfile: loadProfile,
        setProfileState: setProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
