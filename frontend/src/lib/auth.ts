import { onAuthStateChanged, signOut, type Unsubscribe, type User } from "firebase/auth";
import { auth } from "./firebase";

export function onSession(callback: (user: User | null) => void): Unsubscribe {
  if (!auth) {
    callback(null);
    return () => {};
  }

  return onAuthStateChanged(auth, callback);
}

export async function clearSession(): Promise<void> {
  if (!auth) {
    throw new Error("Firebase is not configured. Check your .env file.");
  }

  await signOut(auth);
}
