import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase/firebase";

const ProtectedRoute = ({ children }) => {
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setStatus("signed-out");
        return;
      }

      const userSnap = await getDoc(doc(db, "users", user.uid));
      const access = userSnap.exists() ? userSnap.data()?.access : false;
      const hasAccess = access === true || access === "true";

      setStatus(hasAccess ? "allowed" : "blocked");
    });

    return () => unsubscribe();
  }, []);

  if (status === "loading") return null;
  if (status === "signed-out") return <Navigate to="/" replace />;
  if (status === "blocked") return <Navigate to="/access-pending" replace />;

  return children;
};

export default ProtectedRoute;