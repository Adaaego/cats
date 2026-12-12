import { auth } from "./firebase";
import { createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  sendPasswordResetEmail, 
  sendEmailVerification, 
  signOut } from "firebase/auth";



export const doCreateWithEmailAndPassword = (email, password) => createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
export const doSignInWithEmailAndPassword = (email, password) => signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
export const doSignOut = () => signOut(auth);


export const doResetPassword = (email) => sendPasswordResetEmail(auth, email.trim().toLowerCase());

export const doSendEmailVerification = (user = auth.currentUser) => {
  if (!user) throw new Error("No authenticated user found.");
  return sendEmailVerification(user);
};
