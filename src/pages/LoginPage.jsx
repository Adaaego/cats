import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Church, Mail, Lock, CheckCircle, AlertCircle } from "lucide-react";
import { sendEmailVerification } from "firebase/auth";
import { doc, setDoc, serverTimestamp, getDoc } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { Button } from "../components/ui/Button";
import {
  doSignInWithEmailAndPassword,
  doCreateWithEmailAndPassword,
  doSignOut,
  doResetPassword,
} from "../firebase/authMethods";

const REMEMBER_ME_KEY = "st_monica_remember_me";
const REMEMBERED_EMAIL_KEY = "st_monica_remembered_email";

const LoginPage = () => {
  const navigate = useNavigate();

  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const dashboardPath = "/dashboard";
  const attendancePath = "/attendance";
  const accessPendingPath = "/access-pending";

  useEffect(() => {
    const savedRememberMe = localStorage.getItem(REMEMBER_ME_KEY) === "true";
    const savedEmail = localStorage.getItem(REMEMBERED_EMAIL_KEY) || "";

    if (savedRememberMe && savedEmail) {
      setRememberMe(true);
      setEmail(savedEmail);
    }
  }, []);

  const getAuthErrorMessage = (error) => {
    switch (error?.code) {
      case "auth/invalid-email":
        return "Please enter a valid email address.";
      case "auth/user-not-found":
      case "auth/wrong-password":
      case "auth/invalid-credential":
        return "Invalid email or password.";
      case "auth/email-already-in-use":
        return "An authentication account already exists for this email. Try signing in, resetting the password, or resending the verification email.";
      case "auth/weak-password":
        return "Password should be at least 6 characters long.";
      case "auth/too-many-requests":
        return "Too many attempts. Please try again later.";
      default:
        return error?.message || "Something went wrong. Please try again.";
    }
  };

  const ensureUserDocExists = async (user) => {
    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      await setDoc(userRef, {
        email: user.email,
        role: "member",
        access: false,
        createdAt: serverTimestamp(),
      });
    }
  };

  const getUserProfile = async (user) => {
    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      return {
        access: false,
        role: "member",
      };
    }

    const data = userSnap.data();

    return {
      access: data?.access === true || data?.access === "true",
      role: data?.role || "member",
    };
  };

  const persistRememberedEmail = (normalizedEmail) => {
    if (rememberMe) {
      localStorage.setItem(REMEMBER_ME_KEY, "true");
      localStorage.setItem(REMEMBERED_EMAIL_KEY, normalizedEmail);
    } else {
      localStorage.removeItem(REMEMBER_ME_KEY);
      localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isLoading) return;

    setError("");
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (mode === "signup") {
      if (!confirmPassword) {
        setError("Please confirm your password.");
        return;
      }

      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    try {
      setIsLoading(true);

      if (mode === "signup") {
        const userCredential = await doCreateWithEmailAndPassword(
          normalizedEmail,
          password
        );

        const user = userCredential.user;

        await ensureUserDocExists(user);
        await sendEmailVerification(user);
        await doSignOut();

        persistRememberedEmail(normalizedEmail);

        setMessage(
          `Account created successfully. A verification email has been sent to ${normalizedEmail}. Please verify your email before signing in.`
        );

        setMode("signin");
        setPassword("");
        setConfirmPassword("");
      } else {
        const userCredential = await doSignInWithEmailAndPassword(
          normalizedEmail,
          password
        );

        const user = userCredential.user;

        await ensureUserDocExists(user);
        await user.reload();

        if (!user.emailVerified) {
          await doSignOut();
          setError(
            "Your account exists, but your email is not verified yet. Click 'Resend verification email' below."
          );
          return;
        }

        persistRememberedEmail(normalizedEmail);

        const { access, role } = await getUserProfile(user);

        if (!access) {
          await doSignOut();
          navigate(accessPendingPath, { replace: true });
          return;
        }

        if (role === "attendance") {
          navigate(attendancePath, { replace: true });
          return;
        }

        if (role === "admin") {
          navigate(dashboardPath, { replace: true });
          return;
        }

        navigate(dashboardPath, { replace: true });
      }
    } catch (error) {
      console.error("Auth error:", error);
      setError(getAuthErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (isLoading) return;

    setError("");
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError("Enter your email address first, then click Forgot Password.");
      return;
    }

    try {
      setIsLoading(true);
      await doResetPassword(normalizedEmail);
      setMessage(`Password reset email sent to ${normalizedEmail}.`);
    } catch (error) {
      console.error("Reset password error:", error);
      setError(getAuthErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (isLoading) return;

    setError("");
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password) {
      setError(
        "Enter the email and password for the account, then click Resend verification email."
      );
      return;
    }

    try {
      setIsLoading(true);

      const userCredential = await doSignInWithEmailAndPassword(
        normalizedEmail,
        password
      );

      const user = userCredential.user;

      await ensureUserDocExists(user);
      await sendEmailVerification(user);
      await doSignOut();

      persistRememberedEmail(normalizedEmail);

      setMessage(
        `Verification email sent to ${normalizedEmail}. Please also check spam or promotions folders.`
      );
    } catch (error) {
      console.error("Resend verification error:", error);
      setError(getAuthErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  const inputClass =
    "w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all text-base";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-muted/50 to-background px-4 py-10 sm:py-12">
      <div className="w-full max-w-sm sm:max-w-md">
        <div className="bg-card rounded-xl shadow-xl p-6 sm:p-10 border border-border">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 bg-primary/10 rounded-full mb-4">
              <Church size={26} className="text-primary" strokeWidth={1.8} />
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-foreground">ST. MONICA</h1>
            <p className="text-foreground font-semibold mt-1 text-sm sm:text-base">Anglican Church</p>
            <p className="text-muted-foreground text-xs sm:text-sm mt-2">Management System</p>
          </div>

          <div className="flex mb-6 rounded-lg border border-border overflow-hidden">
            {[
              { id: "signin", label: "Sign In" },
              { id: "signup", label: "Create Account" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  setError("");
                  setMessage("");
                  setPassword("");
                  setConfirmPassword("");
                }}
                className={`flex-1 py-2.5 sm:py-3 text-sm font-semibold transition-colors ${
                  mode === m.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5 sm:mb-2">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`${inputClass} pl-10`}
                  disabled={isLoading}
                  placeholder="your.email@example.com"
                  autoComplete="email"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5 sm:mb-2">
                Password
              </label>
              <div className="relative">
                <Lock
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pl-10`}
                  disabled={isLoading}
                  placeholder="Enter your password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                />
              </div>
            </div>

            {mode === "signup" && (
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5 sm:mb-2">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`${inputClass} pl-10`}
                    disabled={isLoading}
                    placeholder="Confirm your password"
                    autoComplete="new-password"
                  />
                </div>
              </div>
            )}

            {mode === "signin" && (
              <>
                <label className="flex items-center gap-3 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setRememberMe(checked);

                      if (!checked) {
                        localStorage.removeItem(REMEMBER_ME_KEY);
                        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
                      }
                    }}
                    disabled={isLoading}
                    className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                  />
                  <span>Remember me</span>
                </label>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={isLoading}
                    className="text-sm text-primary hover:underline disabled:opacity-60 text-left"
                  >
                    Forgot password?
                  </button>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={isLoading}
                    className="text-sm text-primary hover:underline disabled:opacity-60 text-left sm:text-right"
                  >
                    Resend verification email
                  </button>
                </div>
              </>
            )}

            {error && (
              <div className="flex items-start gap-3 p-3.5 sm:p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm font-medium">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {message && (
              <div className="flex items-start gap-3 p-3.5 sm:p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm font-medium">
                <CheckCircle size={16} className="shrink-0 mt-0.5" />
                <span>{message}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full px-4 py-3 text-base mt-1"
            >
              {isLoading
                ? mode === "signup"
                  ? "Creating Account..."
                  : "Signing In..."
                : mode === "signup"
                ? "Create Account"
                : "Sign In"}
            </Button>
          </form>

          <div className="mt-6 sm:mt-8 pt-5 sm:pt-6 border-t border-border">
            <p className="text-center text-xs text-muted-foreground">
              {mode === "signup"
                ? "Create an account to get started"
                : "Enter your details to continue"}
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground mt-5 sm:mt-6">
          © 2026 St Monica&apos;s Anglican Church. All rights reserved.
        </p>
      </div>
    </div>
  );
};

export default LoginPage;