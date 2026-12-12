// All Firebase code lives here. Pages import it only when they need the cloud,
// so the victim form still works even if this file could not be loaded offline.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, signInAnonymously, signInWithEmailAndPassword, signOut, onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, onSnapshot, collection,
  query, where, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import { classifyPriority } from './common.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ---------------- victim side ----------------

// Victims never see a login form: Firebase creates an anonymous account in the background.
// It gives each device a uid, so only that device can update the live location of its own report.
export function ensureAnonymous() {
  return new Promise((resolve, reject) => {
    const off = onAuthStateChanged(auth, async (user) => {
      off();
      try {
        resolve(user ? user.uid : (await signInAnonymously(auth)).user.uid);
      } catch (e) {
        reject(e);
      }
    });
  });
}

// Safe to call twice for the same report: if it already exists we do nothing.
export async function sendReport(r, uid) {
  const ref = doc(db, 'reports', r.id);
  const snap = await getDoc(ref);
  if (snap.exists()) return 'exists';
  const peopleAffected = Math.min(Math.max(parseInt(r.peopleAffected, 10) || 1, 1), 10000);
  await setDoc(ref, {
    ownerUid: uid,
    name: String(r.name).slice(0, 80),
    phone: String(r.phone || '').slice(0, 20),
    disasterType: r.disasterType,
    peopleAffected,
    injuries: r.injuries,
    immediateDanger: !!r.immediateDanger,
    description: String(r.description).slice(0, 1000),
    location: r.location ? { lat: r.location.lat, lng: r.location.lng, accuracy: r.location.accuracy ?? null } : null,
    locationUpdatedAt: serverTimestamp(),
    priority: classifyPriority({ ...r, peopleAffected }),
    status: 'Pending',
    assignedTo: '',
    createdAtDevice: r.createdAt,
    receivedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return 'created';
}

// Live GPS of the victim: overwrite the location of their own report.
export function updateReportLocation(id, loc) {
  return updateDoc(doc(db, 'reports', id), {
    location: { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy ?? null },
    locationUpdatedAt: serverTimestamp(),
  });
}

// Real-time status of one report (Pending / Assigned / Resolved) for the victim.
export function watchReport(id, onData) {
  return onSnapshot(doc(db, 'reports', id), (snap) => snap.exists() && onData(snap.data()), (e) => console.warn(e));
}

// ---------------- rescue team side ----------------

// Returns {uid, name} if the signed-in user is an authorised rescue member, otherwise null.
export function currentRescueUser() {
  return new Promise((resolve) => {
    const off = onAuthStateChanged(auth, async (user) => {
      off();
      if (!user || user.isAnonymous) return resolve(null);
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        resolve(snap.exists() && snap.data().role === 'rescue'
          ? { uid: user.uid, name: snap.data().name || user.email }
          : null);
      } catch (e) {
        resolve(null);
      }
    });
  });
}

export async function loginRescue(email, password) {
  await signInWithEmailAndPassword(auth, email, password);
  const user = await currentRescueUser();
  if (!user) {
    await signOut(auth);
    throw new Error('This account is not authorised as a rescue team member.');
  }
  return user;
}

export function logout() {
  return signOut(auth);
}

const snapToList = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

// All reports, live.
export function watchReports(onList, onError) {
  return onSnapshot(collection(db, 'reports'), (snap) => onList(snapToList(snap)), onError);
}

// Only victims who are NOT rescued yet, live. A report disappears from this list the moment it is marked Resolved.
export function watchUnrescued(onList, onError) {
  const q = query(collection(db, 'reports'), where('status', 'in', ['Pending', 'Assigned']));
  return onSnapshot(q, (snap) => onList(snapToList(snap)), onError);
}

export function watchTeams(onList, onError) {
  return onSnapshot(collection(db, 'teams'), (snap) => onList(snapToList(snap)), onError);
}

export function writeTeamLocation(user, pos) {
  return setDoc(doc(db, 'teams', user.uid), {
    name: user.name,
    lat: pos.lat,
    lng: pos.lng,
    accuracy: pos.accuracy ?? null,
    updatedAt: serverTimestamp(),
  });
}

export function removeTeamLocation(uid) {
  return deleteDoc(doc(db, 'teams', uid));
}

export function assignReport(id, teamName) {
  return updateDoc(doc(db, 'reports', id), {
    status: 'Assigned',
    assignedTo: teamName,
    updatedAt: serverTimestamp(),
  });
}

export function markRescued(id, uid) {
  return updateDoc(doc(db, 'reports', id), {
    status: 'Resolved',
    rescuedAt: serverTimestamp(),
    rescuedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

export function reopenReport(id) {
  return updateDoc(doc(db, 'reports', id), {
    status: 'Pending',
    assignedTo: '',
    rescuedAt: deleteField(),
    rescuedBy: deleteField(),
    updatedAt: serverTimestamp(),
  });
}
