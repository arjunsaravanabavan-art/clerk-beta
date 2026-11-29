import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-904327a9-6751-460a-a5c5-4251cfd5d7ce';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

// Configured Google OAuth scopes (Docs, Sheets, Search Console)
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/webmasters',
];

// Basic Firebase Auth provider (no restricted Workspace scopes)
const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// Full Google Search Console + Docs + Sheets OAuth provider (on-demand)
function buildWorkspaceGoogleProvider(options?: { forceConsent?: boolean; loginHint?: string }) {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {};
  if (options?.forceConsent) {
    params.prompt = 'consent';
  }
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  return provider;
}

const GSC_SESSION_STORAGE_KEY = 'dreamclerk_gsc_session_v1';
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000; // Google OAuth access tokens last 60m; refresh window at 55m

interface StoredGscSession {
  token: string;
  expiresAt: number;
  email: string;
}

function readStoredGscSession(): StoredGscSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GSC_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGscSession>;
    if (!parsed?.token || typeof parsed.expiresAt !== 'number') return null;
    if (parsed.expiresAt <= Date.now() + 30_000) {
      window.localStorage.removeItem(GSC_SESSION_STORAGE_KEY);
      return null;
    }
    return {
      token: String(parsed.token),
      expiresAt: parsed.expiresAt,
      email: String(parsed.email || ''),
    };
  } catch {
    return null;
  }
}

function writeStoredGscSession(token: string | null, email = '') {
  if (typeof window === 'undefined') return;
  try {
    if (!token) {
      window.localStorage.removeItem(GSC_SESSION_STORAGE_KEY);
      return;
    }
    const session: StoredGscSession = {
      token,
      expiresAt: Date.now() + DEFAULT_TOKEN_TTL_MS,
      email,
    };
    window.localStorage.setItem(GSC_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

// Persistent Google OAuth access token cache (survives page reloads until Google's 60m expiry)
const initialSession = readStoredGscSession();
let cachedWorkspaceToken: string | null = initialSession?.token ?? null;
let cachedWorkspaceExpiresAt: number = initialSession?.expiresAt ?? 0;
let cachedWorkspaceEmail: string = initialSession?.email ?? '';
let isSigningIn = false;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export function subscribeToAuth(
  onUserChange: (user: User | null, hasWorkspaceToken: boolean) => void
) {
  return onAuthStateChanged(auth, (user) => {
    const token = getWorkspaceAccessToken();
    onUserChange(user, Boolean(token));
  });
}

// Standard Firebase Cloud Sync sign-in
export async function signInBasicFirebase(): Promise<User> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, basicGoogleProvider);
    return result.user;
  } finally {
    isSigningIn = false;
  }
}

// On-demand Google Search Console + Docs + Sheets OAuth consent (persisted across refreshes)
export async function connectGoogleWorkspace(options?: {
  forceConsent?: boolean;
}): Promise<{
  user: User;
  accessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const loginHint = auth.currentUser?.email || cachedWorkspaceEmail || undefined;
    const provider = buildWorkspaceGoogleProvider({
      forceConsent: options?.forceConsent ?? !cachedWorkspaceEmail,
      loginHint,
    });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken ?? null;
    const email = result.user.email || loginHint || '';
    cachedWorkspaceToken = token;
    cachedWorkspaceExpiresAt = token ? Date.now() + DEFAULT_TOKEN_TTL_MS : 0;
    cachedWorkspaceEmail = email;
    writeStoredGscSession(token, email);
    return {
      user: result.user,
      accessToken: cachedWorkspaceToken,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (
      raw.includes('access_denied') ||
      raw.includes('403') ||
      raw.includes('popup-closed-by-user') ||
      raw.includes('cancelled')
    ) {
      throw new Error(
        `Google Search Console / Workspace authorization was blocked or cancelled. If you saw Error 403, add your Gmail under APIs & Services > OAuth consent screen > Test users in project ${FIREBASE_PROJECT_ID} and retry.`
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getWorkspaceAccessToken(): string | null {
  if (cachedWorkspaceToken && cachedWorkspaceExpiresAt > Date.now() + 15_000) {
    return cachedWorkspaceToken;
  }
  const stored = readStoredGscSession();
  if (stored) {
    cachedWorkspaceToken = stored.token;
    cachedWorkspaceExpiresAt = stored.expiresAt;
    cachedWorkspaceEmail = stored.email;
    return stored.token;
  }
  cachedWorkspaceToken = null;
  cachedWorkspaceExpiresAt = 0;
  return null;
}

export function getWorkspaceTokenMeta(): {
  token: string | null;
  expiresAt: number;
  email: string;
  remainingMs: number;
} {
  const token = getWorkspaceAccessToken();
  return {
    token,
    expiresAt: cachedWorkspaceExpiresAt,
    email: cachedWorkspaceEmail,
    remainingMs: token ? Math.max(0, cachedWorkspaceExpiresAt - Date.now()) : 0,
  };
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceToken = null;
  cachedWorkspaceExpiresAt = 0;
  writeStoredGscSession(null);
}

export async function signOutWorkspace(): Promise<void> {
  clearWorkspaceAccessToken();
  cachedWorkspaceEmail = '';
  await signOut(auth);
}

export function createSafeDocId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}
