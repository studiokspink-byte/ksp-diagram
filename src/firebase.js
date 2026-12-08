import { initializeApp } from 'firebase/app';
import { isAllowedEmail, parseAllowlist, describePolicy } from './authz';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut as firebaseSignOut,
  onAuthStateChanged 
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  deleteDoc, 
  collection, 
  onSnapshot,
  writeBatch,
  serverTimestamp 
} from 'firebase/firestore';

// Viteの環境変数またはプレースホルダーから設定を取得
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// 会社ドメインと個別許可アドレス（環境変数またはプレースホルダー）
export const COMPANY_DOMAIN = import.meta.env.VITE_COMPANY_DOMAIN || "${COMPANY_DOMAIN}";
export const ALLOWED_EMAILS = parseAllowlist(import.meta.env.VITE_ALLOWED_EMAILS || "");

// Firebase Appの初期化
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Google 認証プロバイダ
// 許可判定はサインイン後にメールアドレスで行う（hd は Workspace 以外では効かず、
// 指定するとアカウント選択の挙動も変わるため使わない）。
const googleProvider = new GoogleAuthProvider();

/**
 * ユーザーのメールアドレスが許可された会社ドメインか検証
 */
export const isValidCompanyUser = (user) => {
  if (!user || !user.email) return false;
  const domain = COMPANY_DOMAIN === "${COMPANY_DOMAIN}" ? '' : COMPANY_DOMAIN;
  return isAllowedEmail(user.email, { domain, allowlist: ALLOWED_EMAILS });
};

/** 拒否メッセージに出す許可条件の説明 */
export const describePolicyForUser = () =>
  describePolicy({
    domain: COMPANY_DOMAIN === "${COMPANY_DOMAIN}" ? '' : COMPANY_DOMAIN,
    allowlist: ALLOWED_EMAILS,
  });

/**
 * Google ログイン実行（ドメイン検証付き）
 */
export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;

    if (!isValidCompanyUser(user)) {
      await firebaseSignOut(auth);
      throw new Error(`アクセスが拒否されました。このシステムは ${describePolicyForUser()} のみ使用可能です。`);
    }
    return user;
  } catch (error) {
    console.error("Google Sign-In Error:", error);
    throw error;
  }
};

/**
 * ログアウト実行
 */
export const signOutUser = async () => {
  await firebaseSignOut(auth);
};

export {
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  collection,
  onSnapshot,
  writeBatch,
  serverTimestamp
};
