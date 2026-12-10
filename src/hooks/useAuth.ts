import {
  browserPopupRedirectResolver,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from "../firebase";
import { fetchTrialStatus } from "../services/api";

export const ADMIN_EMAIL = "ojobolu65@gmail.com";
const GUEST_TRIAL_LOCAL_KEY = "voxa_guest_trial_used_v1";

function readLocalGuestUsed(): boolean {
  try {
    return localStorage.getItem(GUEST_TRIAL_LOCAL_KEY) === "1";
  } catch {
    return false;
  }
}

export function useAuth(
  onToast: (type: "info" | "warning" | "error", message: string) => void
) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [guestTrialUsed, setGuestTrialUsed] = useState<boolean>(() =>
    readLocalGuestUsed()
  );

  const isAdmin = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL
  );

  const syncUserProfile = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.email || !firebaseUser.emailVerified) return;
    const userRef = doc(db, "users", firebaseUser.uid);
    const path = `users/${firebaseUser.uid}`;
    try {
      const snap = await getDoc(userRef);
      const safeName = (firebaseUser.displayName || "").slice(0, 120);
      if (!snap.exists()) {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: safeName,
          generationCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existing = snap.data();
        if (existing.displayName !== safeName) {
          await updateDoc(userRef, {
            displayName: safeName,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      // Surface structured Firestore permission context if rules deny
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch {
        // Already logged cleanly via handleFirestoreError
      }
    }
  }, []);

  const refreshTrialStatus = useCallback(async (currentUser?: User | null) => {
    const active = currentUser === undefined ? auth.currentUser : currentUser;
    const token = active ? await active.getIdToken().catch(() => null) : null;
    const status = await fetchTrialStatus(token);
    if (!status.authenticated) {
      const used = status.trialUsed || readLocalGuestUsed();
      setGuestTrialUsed(used);
      if (used) {
        try {
          localStorage.setItem(GUEST_TRIAL_LOCAL_KEY, "1");
        } catch {
          // Ignore storage errors
        }
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        syncUserProfile(nextUser);
      }
      await refreshTrialStatus(nextUser);
    });
    return unsubscribe;
  }, [refreshTrialStatus, syncUserProfile]);

  const markGuestTrialUsed = useCallback(() => {
    setGuestTrialUsed(true);
    try {
      localStorage.setItem(GUEST_TRIAL_LOCAL_KEY, "1");
    } catch {
      // Ignore
    }
  }, []);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      return await current.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithGmail = useCallback(async (): Promise<boolean> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver
      );
      if (result.user) {
        onToast(
          "info",
          `Signed in as ${result.user.email || "Gmail user"}. Unlimited free access unlocked.`
        );
      }
      return true;
    } catch (err: unknown) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code: string }).code)
          : "";
      const rawMessage = err instanceof Error ? err.message : String(err ?? "");
      console.error("[Voxa Auth] Gmail sign-in failed:", code, rawMessage);

      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        onToast("info", "Gmail sign-in cancelled.");
      } else if (code === "auth/popup-blocked") {
        const msg =
          "Sign-in popup was blocked by your browser. Allow popups for this site or open Voxa in a new browser tab.";
        setAuthError(msg);
        onToast("warning", msg);
      } else if (code === "auth/web-storage-unsupported") {
        const msg =
          "Browser third-party cookies or storage are blocked in this embedded view. Allow cookies or open Voxa in a new tab to sign in with Gmail.";
        setAuthError(msg);
        onToast("error", msg);
      } else if (code === "auth/unauthorized-domain") {
        const host =
          typeof window !== "undefined" ? window.location.hostname : "this domain";
        const msg = `Domain "${host}" is not authorized for Gmail sign-in in Firebase Authentication.`;
        setAuthError(msg);
        onToast("error", msg);
      } else if (code === "auth/operation-not-allowed") {
        const msg =
          "Google sign-in provider is not enabled in Firebase Authentication for this project.";
        setAuthError(msg);
        onToast("error", msg);
      } else if (code === "auth/network-request-failed") {
        const msg =
          "Network error reaching Google Sign-In. Check your connection or disable ad blockers and try again.";
        setAuthError(msg);
        onToast("error", msg);
      } else if (code === "auth/internal-error") {
        const msg =
          "Google Sign-In hit a browser storage or iframe restriction. Open Voxa in a new browser tab and try signing in again.";
        setAuthError(msg);
        onToast("error", msg);
      } else {
        const msg = `Could not complete Gmail sign-in${code ? ` (${code})` : ""}. Try opening Voxa in a new tab or allowing popups and cookies.`;
        setAuthError(msg);
        onToast("error", msg);
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, [onToast]);

  const signOutGmail = useCallback(async () => {
    try {
      await signOut(auth);
      onToast("info", "Signed out.");
    } catch {
      onToast("error", "Could not sign out.");
    }
  }, [onToast]);

  const recordSignedInGeneration = useCallback(
    async (entry: {
      voiceId: string;
      voiceName: string;
      characters: number;
      durationSeconds: number;
      fullText: string;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;

      const userRef = doc(db, "users", current.uid);
      const genId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const genRef = doc(db, "users", current.uid, "generations", genId);

      try {
        await updateDoc(userRef, {
          generationCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `users/${current.uid}`);
        } catch {
          // Logged
        }
      }

      const preview = entry.fullText.trim().replace(/\s+/g, " ").slice(0, 180) || "Audio";
      try {
        await setDoc(genRef, {
          ownerId: current.uid,
          voiceId: entry.voiceId,
          voiceName: entry.voiceName.slice(0, 64),
          characters: Math.min(20000, Math.max(1, Math.round(entry.characters))),
          durationSeconds: Math.max(0, Number(entry.durationSeconds) || 0),
          textPreview: preview,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `users/${current.uid}/generations/${genId}`
          );
        } catch {
          // Logged
        }
      }
    },
    []
  );

  return {
    user,
    authReady,
    signingIn,
    authError,
    clearAuthError,
    guestTrialUsed,
    isAdmin,
    getAuthToken,
    signInWithGmail,
    signOutGmail,
    markGuestTrialUsed,
    recordSignedInGeneration,
  };
}
