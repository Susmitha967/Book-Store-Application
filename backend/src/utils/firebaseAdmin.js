/**
 * Firebase Admin SDK initialization and ID token verification for Google Sign-In.
 */
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import env from "../config/env.js";
import AppError from "../utils/AppError.js";

/** Return the singleton Firebase Admin app configured with FIREBASE_PROJECT_ID. */
function getFirebaseApp() {
  if (!env.firebaseProjectId) {
    throw new AppError("Firebase Google Sign-In is not configured on the server (missing FIREBASE_PROJECT_ID).", 503);
  }
  const existing = getApps();
  if (existing.length > 0) {
    return existing[0];
  }
  return initializeApp({ projectId: env.firebaseProjectId });
}

/** Verify a client-supplied Firebase ID token and return its decoded claims. */
export async function verifyFirebaseIdToken(idToken) {
  const app = getFirebaseApp();
  try {
    return await getAuth(app).verifyIdToken(idToken);
  } catch (error) {
    throw new AppError(`Invalid or expired Google sign-in token: ${error.message}`, 401);
  }
}

