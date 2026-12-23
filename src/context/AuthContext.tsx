import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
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
  signingIn: boolean;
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
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signInInFlightRef = useRef(false);

  const loadProfile = useCallback(async () => {
    const delays = [600, 1400];
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= delays.length; attempt += 1) {
      try {
        const res = await authFetch('/api/auth/me');
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Could not load household profile.');
        }
        const data = await res.json();
        setProfile(data.profile);
        setAuthError(null);
        return;
      } catch (err) {
        lastError = err;
        const isTransientNetwork =
          err instanceof TypeError && /failed to fetch|network/i.test(err.message);
        if (isTransientNetwork && attempt < delays.length) {
          await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
          continue;
        }
        break;
      }
    }

    const isNetworkErr =
      lastError instanceof TypeError && /failed to fetch|network/i.test(lastError.message);
    if (!isNetworkErr) {
      console.error('Failed to load profile:', lastError);
    }
    setAuthError(
      isNetworkErr
        ? 'Could not reach the server. Please check your connection and try refreshing.'
        : lastError instanceof Error
          ? lastError.message
          : 'Unable to sync account.',
    );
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
    if (signInInFlightRef.current) {
      return;
    }
    signInInFlightRef.current = true;
    setSigningIn(true);
    try {
      setAuthError(null);
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: string }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      console.error('Sign in failed:', err);
      if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by your browser. Please allow popups and try again.');
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      signInInFlightRef.current = false;
      setSigningIn(false);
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
        signingIn,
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
