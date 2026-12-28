import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut,
  type User,
} from "firebase/auth";
import {
  collection, doc, getDocFromServer, getDocsFromServer, initializeFirestore,
  onSnapshot, persistentLocalCache, persistentMultipleTabManager, query, runTransaction,
  serverTimestamp, setDoc, type Unsubscribe, writeBatch,
} from "firebase/firestore";
import { sampleAdventures, type Adventure } from "./data";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const cloudEnabled = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
const app = cloudEnabled ? (getApps().length ? getApp() : initializeApp(config)) : undefined;
export const auth = app ? getAuth(app) : undefined;
export const db = app
  ? initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  : undefined;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export function observeAuth(callback: (user: User | null) => void): Unsubscribe {
  if (!auth) return () => undefined;
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  if (!auth) throw new Error("Cloud sign-in is not configured. Add the Firebase VITE_FIREBASE_* values to your deployment.");
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    const authError = error as { code?: string };
    if (authError.code === "auth/unauthorized-domain") {
      throw new Error(`This domain (${window.location.hostname}) is not authorized for Firebase sign-in. Add it under Firebase Console → Authentication → Settings → Authorized domains, then retry.`);
    }
    if (authError.code === "auth/popup-blocked") throw new Error("Your browser blocked the sign-in popup. Allow popups for this site and try again.");
    throw error;
  }
}

export async function signOutGoogle(): Promise<void> {
  if (auth) await signOut(auth);
}

const userRef = (uid: string) => doc(db!, "users", uid);
const adventuresRef = (uid: string) => collection(db!, "users", uid, "adventures");
const atlasRef = (uid: string) => doc(db!, "users", uid, "preferences", "atlas");

export async function loadCloudAtlas(uid: string): Promise<{ adventures: Adventure[]; preferences: Record<string, unknown> }> {
  if (!db) throw new Error("Cloud database is not configured.");
  const [profile, serverAdventures, preferences] = await Promise.all([
    getDocFromServer(userRef(uid)),
    getDocsFromServer(adventuresRef(uid)),
    getDocFromServer(atlasRef(uid)),
  ]);
  const firstAccountSnapshot = !profile.exists();
  const samplesSeeded = preferences.data()?.samplesSeeded === true;
  if (firstAccountSnapshot && serverAdventures.empty && !samplesSeeded) {
    await runTransaction(db, async (transaction) => {
      const currentProfile = await transaction.get(userRef(uid));
      const currentPreferences = await transaction.get(atlasRef(uid));
      if (currentProfile.exists()) return;
      transaction.set(userRef(uid), { createdAt: serverTimestamp(), schemaVersion: 1 });
      if (serverAdventures.empty && currentPreferences.data()?.samplesSeeded !== true) {
        for (const trip of sampleAdventures) transaction.set(doc(adventuresRef(uid), trip.id), trip);
        transaction.set(atlasRef(uid), { countryOverrides: { IN: { status: "Bucket list", years: [] } }, customCategories: ["Mountain", "Coast", "High altitude", "Slow travel"], samplesSeeded: true });
      }
    });
    const [seededAdventures, seededPreferences] = await Promise.all([
      getDocsFromServer(adventuresRef(uid)),
      getDocFromServer(atlasRef(uid)),
    ]);
    return {
      adventures: seededAdventures.docs.map((snapshot) => snapshot.data() as Adventure),
      preferences: seededPreferences.data() ?? {},
    };
  }
  if (!profile.exists()) await setDoc(userRef(uid), { createdAt: serverTimestamp(), schemaVersion: 1 });
  return {
    adventures: serverAdventures.docs.map((snapshot) => snapshot.data() as Adventure),
    preferences: preferences.data() ?? {},
  };
}

export function watchCloudAtlas(
  uid: string,
  onAdventures: (adventures: Adventure[]) => void,
  onPreferences: (preferences: Record<string, unknown>) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  if (!db) return () => undefined;
  const stopAdventures = onSnapshot(adventuresRef(uid), (snapshot) => {
    onAdventures(snapshot.docs.map((entry) => entry.data() as Adventure));
  }, (error) => onError(error));
  const stopPreferences = onSnapshot(atlasRef(uid), (snapshot) => {
    onPreferences(snapshot.data() ?? {});
  }, (error) => onError(error));
  return () => { stopAdventures(); stopPreferences(); };
}

export async function saveCloudAtlas(uid: string, adventures: Adventure[], preferences: Record<string, unknown>, existingIds: string[]): Promise<void> {
  if (!db) throw new Error("Cloud database is not configured.");
  const batch = writeBatch(db);
  const currentIds = new Set(adventures.map((trip) => trip.id));
  for (const trip of adventures) batch.set(doc(adventuresRef(uid), trip.id), trip);
  for (const id of existingIds) if (!currentIds.has(id)) batch.delete(doc(adventuresRef(uid), id));
  batch.set(atlasRef(uid), { ...preferences, updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
}

export async function clearCloudUserData(uid: string): Promise<void> {
  if (!db) throw new Error("Cloud database is not configured.");
  const adventures = await getDocsFromServer(adventuresRef(uid));
  let batch = writeBatch(db);
  let count = 0;
  const commitIfFull = async () => {
    if (count < 400) return;
    await batch.commit();
    batch = writeBatch(db!);
    count = 0;
  };
  for (const adventure of adventures.docs) {
    for (const child of ["media", "stays", "meals"]) {
      const entries = await getDocsFromServer(query(collection(db, "users", uid, "adventures", adventure.id, child)));
      for (const entry of entries.docs) {
        batch.delete(entry.ref);
        count += 1;
        await commitIfFull();
      }
    }
    batch.delete(adventure.ref);
    count += 1;
    await commitIfFull();
  }
  batch.set(atlasRef(uid), { countryOverrides: {}, customCategories: [], categoryAssignments: {}, samplesSeeded: true });
  await batch.commit();
}

