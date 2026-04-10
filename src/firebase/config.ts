import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Firebase project configuration
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "AIzaSyA8xtWCMWk0WOi5twSuiyfNTZJS0LYi1ck",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "gastrohub-c9a02.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "gastrohub-c9a02",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? "gastrohub-c9a02.appspot.com",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "332342186855",
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? "1:332342186855:web:ddb9ff958ba42f07c955c2",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
