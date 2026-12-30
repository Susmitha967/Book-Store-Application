/**
 * Firebase Web SDK helper for client-side "Continue with Google" popup authentication.
 */
import { getApps, initializeApp } from "firebase/app";
import { GoogleAuthProvider, getAuth, signInWithPopup } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || "",
};

/** Indicates whether required Firebase Web SDK env variables are configured. */
export const isFirebaseGoogleConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

/** Open the Google account chooser popup and return the verified Firebase ID token. */
export async function signInWithGooglePopup() {
  if (!isFirebaseGoogleConfigured) {
    throw new Error("Add your Firebase web config (VITE_FIREBASE_*) in frontend/.env to enable Google Sign-In.");
  }

  const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const result = await signInWithPopup(auth, provider);
  return result.user.getIdToken();
}

