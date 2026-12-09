// services/firebase.js
// Firebase Web SDK setup for Patient Portal Google Sign-In.

import { initializeApp, getApps } from 'firebase/app'
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    `${import.meta.env.VITE_FIREBASE_PROJECT_ID || 'lostandfound-dae5b'}.firebaseapp.com`,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'lostandfound-dae5b',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
}

export function isFirebaseWebConfigured() {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)
}

let cachedAuth = null

function getFirebaseAuth() {
  if (!isFirebaseWebConfigured()) {
    throw new Error(
      'Firebase Web API Key is not configured in frontend/.env (VITE_FIREBASE_API_KEY). Add your Firebase Web App config from Firebase Console to enable Google popup sign-in.'
    )
  }
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig)
  if (!cachedAuth) {
    cachedAuth = getAuth(app)
  }
  return cachedAuth
}

export async function signInWithGoogleFirebase() {
  const auth = getFirebaseAuth()
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  const result = await signInWithPopup(auth, provider)
  const idToken = await result.user.getIdToken()
  return {
    idToken,
    email: result.user.email,
    displayName: result.user.displayName,
    photoURL: result.user.photoURL,
  }
}
