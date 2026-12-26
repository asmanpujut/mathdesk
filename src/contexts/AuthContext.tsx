import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  auth,
  db,
  emailToInviteId,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
  usernameToAuthEmail,
} from '../lib/firebase';
import type { UserInvite, UserProfile, UserRole } from '../types/lms';

const BOOTSTRAP_ADMIN_EMAIL = 'asmanpujut@gmail.com';
const BOOTSTRAP_ADMIN_NAME = 'Adi Stiawan,S.Si';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  connectionOk: boolean;
  effectiveRole: UserRole | null;
  effectiveClassId: string | null;
  isPreviewing: boolean;
  setPreviewMode: (role: UserRole | null, classId?: string | null) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithUsernamePassword: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  authError: string | null;
  emailProviderDisabled: boolean;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [connectionOk, setConnectionOk] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [emailProviderDisabled, setEmailProviderDisabled] = useState(false);

  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [previewClassId, setPreviewClassId] = useState<string | null>(null);
  const authSeqRef = useRef(0);

  useEffect(() => {
    testConnection().then((ok) => setConnectionOk(ok));
  }, []);

  const loadOrCreateProfile = async (user: User): Promise<UserProfile | null> => {
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    try {
      const email = (user.email || '').toLowerCase();

      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        const hasCustomOverride =
          typeof window !== 'undefined' &&
          window.localStorage.getItem('mathdesk_admin_name_custom') === '1';
        if (
          email === BOOTSTRAP_ADMIN_EMAIL &&
          user.emailVerified &&
          existing.role === 'admin' &&
          !hasCustomOverride &&
          existing.displayName !== BOOTSTRAP_ADMIN_NAME
        ) {
          await updateDoc(userRef, {
            displayName: BOOTSTRAP_ADMIN_NAME,
            updatedAt: serverTimestamp(),
          });
          return { ...existing, displayName: BOOTSTRAP_ADMIN_NAME };
        }
        return existing;
      }

      const displayName = (user.displayName || email.split('@')[0] || 'Pengguna').slice(0, 120);

      if (email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified) {
        const newAdmin = {
          uid: user.uid,
          displayName: BOOTSTRAP_ADMIN_NAME,
          email,
          role: 'admin' as UserRole,
          classId: null,
          identityNumber: '',
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newAdmin);
        const created = await getDoc(userRef);
        return created.data() as UserProfile;
      }

      let invited: UserInvite | null = null;
      if (email && user.emailVerified) {
        const inviteKey = emailToInviteId(email);
        try {
          const inviteSnap = await getDoc(doc(db, 'user_invites', inviteKey));
          if (inviteSnap.exists()) {
            invited = inviteSnap.data() as UserInvite;
          }
        } catch {
          // Tidak ada undangan
        }
      }

      const newUserPayload = {
        uid: user.uid,
        displayName: invited?.displayName || displayName,
        email,
        role: invited ? invited.role : ('siswa' as UserRole),
        classId: invited?.classId ?? null,
        identityNumber: invited?.identityNumber || '',
        isActive: Boolean(invited),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(userRef, newUserPayload);
      const created = await getDoc(userRef);
      return created.data() as UserProfile;
    } catch (error) {
      if (!auth.currentUser) return null;
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const seq = ++authSeqRef.current;
      if (!user) {
        setFirebaseUser(null);
        setProfile(null);
        setPreviewRole(null);
        setPreviewClassId(null);
        setAuthReady(true);
        return;
      }
      try {
        const loaded = await loadOrCreateProfile(user);
        if (seq !== authSeqRef.current || auth.currentUser?.uid !== user.uid) return;
        setFirebaseUser(user);
        setProfile(loaded);
      } catch (err) {
        if (seq !== authSeqRef.current || !auth.currentUser) return;
        setFirebaseUser(null);
        setProfile(null);
        setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
      } finally {
        if (seq === authSeqRef.current) {
          setAuthReady(true);
        }
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setEmailProviderDisabled(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login Google gagal.';
      setAuthError(msg);
    }
  };

  const signInWithUsernamePassword = async (username: string, password: string) => {
    setAuthError(null);
    setEmailProviderDisabled(false);
    const clean = username.trim();
    if (!clean || !password) {
      setAuthError('Masukkan username dan password Anda.');
      return;
    }
    try {
      const authEmail = usernameToAuthEmail(clean);
      await signInWithEmailAndPassword(auth, authEmail, password);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setEmailProviderDisabled(true);
        setAuthError(
          'Metode login Username/Password (Email/Password) belum diaktifkan di Firebase Console.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-email'
      ) {
        setAuthError('Username atau password salah, atau akun belum dibuat oleh Guru.');
      } else if (code === 'auth/too-many-requests') {
        setAuthError('Terlalu banyak percobaan masuk. Tunggu beberapa saat lalu coba lagi.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Gagal masuk.');
      }
    }
  };

  const signOut = async () => {
    authSeqRef.current += 1;
    setProfile(null);
    setFirebaseUser(null);
    setPreviewRole(null);
    setPreviewClassId(null);
    await firebaseSignOut(auth);
  };

  const refreshProfile = async () => {
    if (!firebaseUser || !auth.currentUser) return;
    const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (snap.exists() && auth.currentUser?.uid === firebaseUser.uid) {
      setProfile(snap.data() as UserProfile);
    }
  };

  const setPreviewMode = (role: UserRole | null, classId: string | null = null) => {
    if (profile?.role !== 'admin') return;
    setPreviewRole(role);
    setPreviewClassId(classId);
  };

  const isPreviewing = Boolean(profile?.role === 'admin' && previewRole && previewRole !== 'admin');
  const effectiveRole: UserRole | null = isPreviewing ? previewRole : profile?.role ?? null;
  const effectiveClassId: string | null = isPreviewing ? previewClassId : profile?.classId ?? null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        connectionOk,
        effectiveRole,
        effectiveClassId,
        isPreviewing,
        setPreviewMode,
        signInWithGoogle,
        signInWithUsernamePassword,
        signOut,
        refreshProfile,
        authError,
        emailProviderDisabled,
        clearAuthError: () => {
          setAuthError(null);
          setEmailProviderDisabled(false);
        },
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
