/**
 * Firebase Web SDK helper for Google Sign-In popup auth and Firebase Email/Password reset sync.
 */
import { getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || "",
};

/** Indicates whether required Firebase Web SDK env variables are configured. */
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

/** Backward-compatible alias for Google Sign-In checks. */
export const isFirebaseGoogleConfigured = isFirebaseConfigured;

function getFirebaseClientAuth() {
  if (!isFirebaseConfigured) {
    throw new Error("Add your Firebase web config (VITE_FIREBASE_*) in frontend/.env to enable Firebase auth.");
  }
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  return getAuth(app);
}

/** Map common Firebase Auth error codes into clear user-facing messages. */
export function formatFirebaseAuthError(error, fallback = "Firebase authentication failed.") {
  const code = error?.code || "";
  if (code === "auth/operation-not-allowed") {
    return "Enable 'Email/Password' in Firebase Console → Authentication → Sign-in method to use Firebase password reset.";
  }
  if (code === "auth/invalid-email") {
    return "Enter a valid email address.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many requests. Please wait a few minutes and try again.";
  }
  if (code === "auth/unauthorized-domain") {
    return "Add this site's domain in Firebase Console → Authentication → Settings → Authorized domains.";
  }
  if (code === "auth/network-request-failed") {
    return "Network error while contacting Firebase. Check your connection and try again.";
  }
  if (code === "auth/expired-action-code" || code === "auth/invalid-action-code") {
    return "This reset link is invalid or has expired. Request a new password reset link.";
  }
  if (code === "auth/weak-password") {
    return "Choose a stronger password with at least 8 characters.";
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Open the Google account chooser popup and return the verified Firebase ID token. */
export async function signInWithGooglePopup() {
  const auth = getFirebaseClientAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const result = await signInWithPopup(auth, provider);
  return result.user.getIdToken();
}

/** Send a password reset email directly through Firebase Authentication. */
export async function sendFirebasePasswordReset(email) {
  const auth = getFirebaseClientAuth();
  const trimmedEmail = String(email || "").trim().toLowerCase();
  const continueUrl = `${window.location.origin}/login`;

  try {
    await sendPasswordResetEmail(auth, trimmedEmail, {
      url: continueUrl,
      handleCodeInApp: false,
    });
  } catch (error) {
    // Retry without continueUrl if the current domain is not yet allowed for continue redirects.
    if (error?.code === "auth/unauthorized-continue-uri" || error?.code === "auth/invalid-continue-uri") {
      await sendPasswordResetEmail(auth, trimmedEmail);
      return;
    }
    throw new Error(formatFirebaseAuthError(error, "Could not send password reset email."));
  }
}

/** Complete a password reset from a Firebase oobCode action link. */
export async function confirmFirebasePasswordReset(oobCode, newPassword) {
  const auth = getFirebaseClientAuth();
  try {
    await confirmPasswordReset(auth, String(oobCode || "").trim(), String(newPassword || ""));
  } catch (error) {
    throw new Error(formatFirebaseAuthError(error, "Could not reset password."));
  }
}

/** Sign in with Firebase Email/Password and return a fresh ID token (used to sync password resets). */
export async function signInFirebaseEmailPassword(email, password) {
  const auth = getFirebaseClientAuth();
  const credential = await signInWithEmailAndPassword(
    auth,
    String(email || "").trim().toLowerCase(),
    String(password || "")
  );
  return credential.user.getIdToken();
}

/**
 * Best-effort sync of a BookNest email/password account into Firebase Auth so
 * future "Forgot password?" requests can be emailed by Firebase without service-account keys.
 */
export async function syncFirebasePasswordAccount(email, password) {
  if (!isFirebaseConfigured) return;
  const trimmedEmail = String(email || "").trim().toLowerCase();
  const rawPassword = String(password || "");
  if (!trimmedEmail || !rawPassword) return;

  try {
    const auth = getFirebaseClientAuth();
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, rawPassword);
    } catch (signInErr) {
      const code = signInErr?.code || "";
      if (code === "auth/user-not-found" || code === "auth/invalid-credential") {
        await createUserWithEmailAndPassword(auth, trimmedEmail, rawPassword);
      } else {
        throw signInErr;
      }
    }
    await signOut(auth).catch(() => {});
  } catch {
    // Best-effort only; never block normal login/signup when Firebase Email/Password isn't enabled yet.
  }
}

