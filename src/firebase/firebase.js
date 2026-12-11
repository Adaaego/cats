import { initializeApp, getApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

// Firebase project configuration

const firebaseConfig = {
  apiKey: "AIzaSyA1xpfYfshf7Q36XDiOngZ2_y8mwDj7jhY",
  authDomain: "cats-1d1df.firebaseapp.com",
  projectId: "cats-1d1df",
  storageBucket: "cats-1d1df.firebasestorage.app",
  messagingSenderId: "809597818833",
  appId: "1:809597818833:web:a8590012c33cfc5fdff2f0",
};

// Initialize Firebase once

const app = getApps().length > 0
  ? getApp()
  : initializeApp(firebaseConfig);

// Firebase services

const auth = getAuth(app);
const storage = getStorage(app);
const db = getFirestore(app);
const functions = getFunctions(app);

export {
  app,
  auth,
  storage,
  db,
  functions,
};