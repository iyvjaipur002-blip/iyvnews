import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'iyvjaipur002@gmail.com';
export const MAX_NEWS_MEDIA_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB per file

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

export const VALIDATION_LIMITS = {
  idMax: 128,
  displayNameMax: 100,
  photoUrlMax: 500,
  cityMax: 80,
  beatMax: 80,
  bioMax: 400,
  emailMax: 160,
  phoneMax: 30,
  portfolioUrlMax: 400,
  applicationNoteMax: 1000,
  titleEnMax: 180,
  titleHiMax: 220,
  summaryEnMax: 500,
  summaryHiMax: 600,
  bodyMax: 15000,
  coverImageUrlMax: 500,
  videoUrlMax: 500,
  readOrDurationMax: 40,
  moderationNoteMax: 600,
  headlineMax: 200,
  detailsMax: 3000,
  reviewerNoteMax: 500,
  logNoteMax: 500,
  portalTitleEnMax: 120,
  portalTitleHiMax: 150,
  editionTaglineEnMax: 180,
  editionTaglineHiMax: 220,
  breakingCustomEnMax: 240,
  breakingCustomHiMax: 280,
  liveHeadingEnMax: 140,
  liveHeadingHiMax: 180,
  liveSubEnMax: 220,
  liveSubHiMax: 260,
  sectionHeadingEnMax: 160,
  sectionHeadingHiMax: 200,
  sectionSubEnMax: 240,
  sectionSubHiMax: 280,
  footerTaglineEnMax: 240,
  footerTaglineHiMax: 280,
  raceTitleEnMax: 160,
  raceTitleHiMax: 200,
  raceRegionEnMax: 100,
  raceRegionHiMax: 120,
  raceHighlightEnMax: 260,
  raceHighlightHiMax: 300,
  pollQuestionEnMax: 200,
  pollQuestionHiMax: 240,
  pollOptionEnMax: 120,
  pollOptionHiMax: 140,
  adBusinessNameMax: 100,
  adHeadlineMax: 160,
  adDescriptionMax: 400,
  adUrlMax: 500,
  adPhoneMax: 30,
} as const;

export function sanitizeText(value: string, maxLen: number): string {
  // Strip ASCII control characters (except \t, \n, \r) before trimming and truncating
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeSafeUrl(
  rawUrl: string,
  maxLen: number,
  options: { allowRelative?: boolean } = {}
): string {
  const cleaned = sanitizeText(rawUrl, maxLen);
  if (!cleaned) return '';

  // Block protocol-relative URLs and whitespace/control-char obfuscation
  if (cleaned.startsWith('//') || /\s/.test(cleaned)) {
    return '';
  }

  if (options.allowRelative && cleaned.startsWith('/')) {
    if (cleaned.includes('..')) return '';
    if (/^\/(?:src\/)?assets\/[a-zA-Z0-9_.\-/]+$/.test(cleaned)) {
      return cleaned;
    }
    return '';
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString().slice(0, maxLen);
  } catch {
    return '';
  }
}

export function formatAuthError(error: unknown, language: 'en' | 'hi'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  if (code === 'auth/popup-blocked') {
    return language === 'hi'
      ? 'ब्राउज़र ने लॉगिन पॉप-अप रोक दिया है। कृपया पॉप-अप अनुमति देकर पुनः प्रयास करें।'
      : 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return language === 'hi'
      ? 'लॉगिन पॉप-अप पूरा होने से पहले बंद हो गया। कृपया पुनः प्रयास करें।'
      : 'Sign-in window was closed before completing login. Please try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return language === 'hi'
      ? 'यह डोमेन Firebase लॉगिन के लिए अधिकृत नहीं है। कृपया अधिकृत URL से खोलें।'
      : 'This domain is not authorized for Google Sign-In. Please open the app from the authorized URL.';
  }
  if (code === 'auth/too-many-requests') {
    return language === 'hi'
      ? 'बहुत अधिक लॉगिन प्रयास हुए हैं। कृपया कुछ मिनट बाद पुनः प्रयास करें।'
      : 'Too many sign-in attempts. Please wait a moment before trying again.';
  }
  if (code === 'auth/network-request-failed') {
    return language === 'hi'
      ? 'नेटवर्क त्रुटि के कारण लॉगिन नहीं हो सका। इंटरनेट जांचें।'
      : 'Network error during sign-in. Please check your connection and try again.';
  }
  return language === 'hi'
    ? 'Google साइन-इन सत्यापित नहीं हो सका। कृपया पुनः प्रयास करें।'
    : 'Google Sign-In could not be verified. Please try again.';
}

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${cleanPrefix}_${Date.now()}_${randomPart}`.slice(0, 120);
}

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

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
