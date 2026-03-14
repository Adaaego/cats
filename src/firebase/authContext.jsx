import { auth, db } from "./firebase.js";
import { useState, useEffect, createContext, useContext } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";

const AuthContext = createContext();

// Hook to access auth values across the app
export const useAuth = () => {
  return useContext(AuthContext);
};

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Listen for login or logout changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, initializeUser);
    return unsubscribe; // stop listening when component unmounts
  }, []);

  // Handles user state when auth changes
  const initializeUser = async (user) => {
    if (user) {
      try {
        const userRef = doc(db, "users", user.uid);
        const userDoc = await getDoc(userRef);

        // Merge Firebase Auth data with Firestore data if it exists
        if (userDoc.exists()) {
          setCurrentUser({ ...user, ...userDoc.data() });
        } else {
          setCurrentUser(user);
        }

        setIsLoggedIn(true);

        // Update login information in Firestore
        await updateDoc(userRef, {
          loggedIn: true,
          status: "active",
          lastLogin: serverTimestamp(),
        });
      } catch (error) {
        console.error("Error initializing user:", error);
        setCurrentUser(user);
        setIsLoggedIn(true);
      }
    } else {
      setCurrentUser(null);
      setIsLoggedIn(false);

      // Update Firestore when the user logs out
      try {
        const currentUid = auth?.currentUser?.uid;

        if (currentUid) {
          const userRef = doc(db, "users", currentUid);
          await updateDoc(userRef, {
            loggedIn: false,
            status: "offline",
          });
        }
      } catch (error) {
        console.error("Error updating logout status:", error);
      }
    }

    setIsLoading(false);
  };

  // Values shared across the application
  const value = {
    currentUser,
    isLoggedIn,
  };

  return (
    <AuthContext.Provider value={value}>
      {!isLoading && children}
    </AuthContext.Provider>
  );
}