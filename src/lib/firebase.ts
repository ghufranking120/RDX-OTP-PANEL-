import {initializeApp} from 'firebase/app';
import {getAuth, GoogleAuthProvider, signInWithPopup, signOut} from 'firebase/auth';
import {doc, getDoc, getDocFromServer, getFirestore, serverTimestamp, setDoc, updateDoc} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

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
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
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

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGooglePopup(): Promise<{idToken: string; email: string | null; uid: string}> {
  const result = await signInWithPopup(auth, googleProvider);
  const idToken = await result.user.getIdToken(true);
  return {
    idToken,
    email: result.user.email,
    uid: result.user.uid,
  };
}

export async function signOutFirebase(): Promise<void> {
  if (auth.currentUser) {
    await signOut(auth).catch(() => undefined);
  }
}

export async function syncUserProfileToFirestore(params: {
  username: string;
  displayName: string;
  preferredCurrency: 'USD' | 'PKR' | 'IDR' | 'EUR' | 'GBP' | 'AED' | 'INR';
  preferredLanguage: 'en' | 'ur' | 'id' | 'ar';
}): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || !current.email) return;

  const uid = current.uid;
  const cleanUsername = params.username.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32) || 'rdxuser';
  const cleanDisplayName = params.displayName.trim().slice(0, 80) || 'RDX User';
  const publicPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    const profileRef = doc(db, 'users', uid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid,
        username: cleanUsername.length >= 3 ? cleanUsername : `${cleanUsername}_rdx`,
        displayName: cleanDisplayName,
        preferredCurrency: params.preferredCurrency,
        preferredLanguage: params.preferredLanguage,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        displayName: cleanDisplayName,
        preferredCurrency: params.preferredCurrency,
        preferredLanguage: params.preferredLanguage,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  try {
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const privateSnap = await getDoc(privateRef);
    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email: current.email.slice(0, 160),
        emailVerified: Boolean(current.emailVerified),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email: current.email.slice(0, 160),
        emailVerified: Boolean(current.emailVerified),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function syncPublicConfigToFirestore(params: {
  brandName: string;
  agencyName: string;
  tagline: string;
  announcementText: string;
  announcementEnabled: boolean;
}): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || current.email !== 'ghufrankingrdx12@gmail.com') return;

  const configPath = 'public_config/site';
  try {
    await setDoc(
      doc(db, 'public_config', 'site'),
      {
        brandName: params.brandName.trim().slice(0, 80) || 'RDX OTP PANEL',
        agencyName: params.agencyName.trim().slice(0, 80) || 'GHUFRAN KING DIGITAL',
        tagline: params.tagline.trim().slice(0, 160) || 'Your Digital Growth Partner.',
        announcementText: params.announcementText.trim().slice(0, 300),
        announcementEnabled: Boolean(params.announcementEnabled),
        updatedAt: serverTimestamp(),
      },
      {merge: true},
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, configPath);
  }
}

