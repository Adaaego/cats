import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { Button } from "../components/ui/Button";
import { doSignOut } from "../firebase/authMethods";

const AccessPendingPage = () => {
  const navigate = useNavigate();

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const handleBackToLogin = async () => {
    setIsLoading(true);
    setError("");

    try {
      await doSignOut();
      navigate("/login", { replace: true });
    } catch (error) {
      console.error("Sign out failed:", error);
      setError("Unable to sign out. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-linear-to-b from-muted/50 to-background px-4">
      <div className="w-full max-w-md bg-card rounded-xl shadow-xl p-8 border border-border text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 bg-primary/10 rounded-full mb-4">
          <AlertCircle
            size={26}
            className="text-primary"
            strokeWidth={1.8}
          />
        </div>

        <h1 className="text-2xl font-bold text-foreground mb-3">
          Access unavailable
        </h1>

        <p className="text-muted-foreground mb-6">
          Your account does not currently have access to the Church
          Management System. Please contact the platform administrator
          for assistance.
        </p>

        {error && (
          <p className="text-sm text-red-600 mb-4">
            {error}
          </p>
        )}

        <Button
          onClick={handleBackToLogin}
          disabled={isLoading}
          className="w-full"
        >
          {isLoading ? "Signing out..." : "Back to Sign In"}
        </Button>

        <p className="text-xs text-muted-foreground mt-6">
          Church Management System
        </p>
      </div>
    </div>
  );
};

export default AccessPendingPage;