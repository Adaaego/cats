import { auth } from "./firebase";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
} from "firebase/auth";

// Create a Firebase authentication account

export const doCreateWithEmailAndPassword = (email, password) => {
  return createUserWithEmailAndPassword(
    auth,
    email.trim().toLowerCase(),
    password
  );
};

// Sign in an existing user

export const doSignInWithEmailAndPassword = (email, password) => {
  return signInWithEmailAndPassword(
    auth,
    email.trim().toLowerCase(),
    password
  );
};

// Sign out the current user

export const doSignOut = () => {
  return signOut(auth);
};

// Send a password reset email

export const doResetPassword = (email) => {
  return sendPasswordResetEmail(
    auth,
    email.trim().toLowerCase()
  );
};

// Send an email verification link

export const doSendEmailVerification = (user = auth.currentUser) => {
  if (!user) {
    throw new Error("No authenticated user found.");
  }

  return sendEmailVerification(user);
};