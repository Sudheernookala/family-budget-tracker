// The only file that loads Firebase. It is imported on demand, so people who
// do not use family sharing never download it.
export { initializeApp } from 'firebase/app';
export {
  GoogleAuthProvider, browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, createUserWithEmailAndPassword, indexedDBLocalPersistence,
  initializeAuth, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut,
} from 'firebase/auth';
export {
  Timestamp, clearIndexedDbPersistence, collection, connectFirestoreEmulator, deleteDoc, deleteField, doc,
  initializeFirestore, onSnapshot, persistentLocalCache, persistentMultipleTabManager, query, setDoc, terminate,
  updateDoc, waitForPendingWrites, where, writeBatch,
} from 'firebase/firestore';
