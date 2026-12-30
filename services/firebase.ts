import { initializeApp } from 'firebase/app';
import { getAuth, initializeAuth, indexedDBLocalPersistence } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage'; // 💡 NOVO: Importando o Storage

// Aqui o seu app puxa as chaves secretas que guardamos no Netlify
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Iniciando o "Prédio" do Firebase
const app = initializeApp(firebaseConfig);

// Abrindo as portas
// No app do iPhone o getAuth() trava esperando uma janela que só existe no
// navegador; initializeAuth usa apenas o armazenamento do aparelho.
export const auth = Capacitor.isNativePlatform() ? initializeAuth(app, { persistence: indexedDBLocalPersistence }) : getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app); // 💡 NOVO: Exportando o cofre de imagens
