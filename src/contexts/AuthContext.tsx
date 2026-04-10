import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { AppUser, AuthContextType } from '../types';

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const snap = await getDoc(doc(db, 'users', user.uid));
          if (snap.exists()) {
            const data = snap.data() as AppUser & { fullName?: string };
            setUserProfile({
              id: snap.id,
              ...data,
              displayName: data.displayName ?? data.fullName ?? '',
            } as AppUser);
          }
        } catch {
          setUserProfile(null);
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });
    return unsub;
  }, []);

  async function login(email: string, password: string) {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const snap = await getDoc(doc(db, 'users', cred.user.uid));
    if (!snap.exists()) throw new Error('User profile not found. Contact admin.');
    const data = snap.data() as AppUser & { fullName?: string };
    const profile = {
      id: snap.id,
      ...data,
      displayName: data.displayName ?? data.fullName ?? '',
    } as AppUser;
    if (profile.status === 'inactive') {
      await signOut(auth);
      throw new Error('Your account has been deactivated. Contact admin.');
    }
    setUserProfile(profile);
  }

  async function logout() {
    await signOut(auth);
    setUserProfile(null);
  }

  return (
    <AuthContext.Provider value={{ currentUser, userProfile, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
