import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase.js';

function splitName(name) {
  const value = String(name ?? '').trim();
  if (!value) return { firstName: '', lastName: '' };
  const parts = value.split(/\s+/);
  return {
    firstName: parts[0] ?? '',
    lastName: parts.slice(1).join(' '),
  };
}

async function readProfile(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function ensureCustomerProfile(user, seed = {}) {
  const ref = doc(db, 'users', user.uid);
  const existing = await readProfile(user.uid);

  if (existing) {
    const patch = {};
    if (!existing.email && user.email) patch.email = user.email;
    if (!existing.role) patch.role = 'customer';
    if (Object.keys(patch).length > 0) {
      await setDoc(ref, { ...patch, updatedAt: serverTimestamp() }, { merge: true });
      return readProfile(user.uid);
    }
    return existing;
  }

  const { firstName, lastName } = splitName(seed.name || user.displayName || '');
  await setDoc(
    ref,
    {
      email: seed.email || user.email || '',
      firstName,
      lastName,
      role: 'customer',
      source: 'site',
      hasCompletedSetup: false,
      setupDone: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  return readProfile(user.uid);
}

export function watchSiteAuth(callback) {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      callback({ user: null, profile: null });
      return;
    }

    try {
      const profile = await ensureCustomerProfile(user, { email: user.email || '' });
      callback({ user, profile });
    } catch {
      callback({ user, profile: null });
    }
  });
}

export async function registerSiteUser({ name, email, password }) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const profile = await ensureCustomerProfile(cred.user, { name, email });
  return { user: cred.user, profile };
}

export async function signInSiteUser({ email, password }) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const profile = await ensureCustomerProfile(cred.user, { email });
  return { user: cred.user, profile };
}

export function signOutSiteUser() {
  return signOut(auth);
}
