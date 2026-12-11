import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  Church,
  Mail,
  Lock,
  CheckCircle,
  AlertCircle,
} from "lucide-react";

import {
  sendEmailVerification,
  getIdTokenResult,
} from "firebase/auth";

import {
  doc,
  setDoc,
  serverTimestamp,
  getDoc,
} from "firebase/firestore";

import { db } from "../firebase/firebase";
import { Button } from "../components/ui/Button";

import {
  doSignInWithEmailAndPassword,
  doCreateWithEmailAndPassword,
  doSignOut,
  doResetPassword,
} from "../firebase/authMethods";

import {
  ROLES,
  ACCOUNT_STATUS,
  getRoleRoute,
  isValidRole,
} from "../Lib/accessConfig";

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

  // Restore the remembered email address

  useEffect(() => {
    const savedRememberMe =
      localStorage.getItem(REMEMBER_ME_KEY) === "true";

    const savedEmail =
      localStorage.getItem(REMEMBERED_EMAIL_KEY) || "";

    if (savedRememberMe && savedEmail) {
      setRememberMe(true);
      setEmail(savedEmail);
    }
  }, []);

  // Convert Firebase authentication errors into readable messages

  const getAuthErrorMessage = (error) => {
    switch (error?.code) {
      case "auth/invalid-email":
        return "Please enter a valid email address.";

      case "auth/user-not-found":
      case "auth/wrong-password":
      case "auth/invalid-credential":
        return "Invalid email or password.";

      case "auth/email-already-in-use":
        return "An account already exists for this email. Try signing in, resetting your password, or resending the verification email.";

      case "auth/weak-password":
        return "Password should be at least 6 characters long.";

      case "auth/too-many-requests":
        return "Too many attempts. Please try again later.";

      case "auth/user-disabled":
        return "Your account has been disabled. Please contact your administrator.";

      default:
        return "Something went wrong. Please try again.";
    }
  };

  // Temporary registration support.
  // New accounts do not receive access automatically.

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

  // Retrieve the user's existing account profile

  const getUserProfile = async (user) => {
    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      return null;
    }

    return userSnap.data();
  };

  // Store or remove the remembered email address

  const persistRememberedEmail = (normalizedEmail) => {
    if (rememberMe) {
      localStorage.setItem(REMEMBER_ME_KEY, "true");

      localStorage.setItem(
        REMEMBERED_EMAIL_KEY,
        normalizedEmail
      );
    } else {
      localStorage.removeItem(REMEMBER_ME_KEY);
      localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  };

  // Handle account registration and sign-in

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

    // Validate registration passwords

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

      // Temporary registration flow.
      // This will be replaced by invitation-based onboarding.

      if (mode === "signup") {
        const userCredential =
          await doCreateWithEmailAndPassword(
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

        return;
      }

      // Authenticate the existing user

      const userCredential =
        await doSignInWithEmailAndPassword(
          normalizedEmail,
          password
        );

      const user = userCredential.user;

      await user.reload();

      // Require email verification

      if (!user.emailVerified) {
        await doSignOut();

        setError(
          "Your email is not verified yet. Click 'Resend verification email' below."
        );

        return;
      }

      // Refresh authentication claims to retrieve
      // the latest account permissions.

      const tokenResult = await getIdTokenResult(
        user,
        true
      );

      // Retrieve the existing Firestore profile.
      // Signing in must not automatically create a profile.

      const profile = await getUserProfile(user);

      // Validate account access, status and role

      const hasAccess =
        profile?.access === true &&
        profile?.status === ACCOUNT_STATUS.ACTIVE &&
        isValidRole(profile?.role) &&
        tokenResult.claims.email_verified === true;

      if (!hasAccess) {
        await doSignOut();

        navigate("/access-pending", {
          replace: true,
        });

        return;
      }

      // Platform Owner access requires both the Firestore
      // role and a trusted Firebase Authentication claim.

      if (
        profile.role === ROLES.PLATFORM_OWNER &&
        tokenResult.claims.platform_owner !== true
      ) {
        await doSignOut();

        navigate("/access-pending", {
          replace: true,
        });

        return;
      }

      persistRememberedEmail(normalizedEmail);

      // Redirect the user to their assigned dashboard

      navigate(getRoleRoute(profile.role), {
        replace: true,
      });
    } catch (error) {
      console.error("Auth error:", error);

      try {
        await doSignOut();
      } catch (signOutError) {
        console.error("Sign out failed:", signOutError);
      }

      setError(getAuthErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  // Send a password reset email

  const handleForgotPassword = async () => {
    if (isLoading) return;

    setError("");
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError(
        "Enter your email address first, then click Forgot Password."
      );

      return;
    }

    try {
      setIsLoading(true);

      await doResetPassword(normalizedEmail);

      setMessage(
        `If an account exists for ${normalizedEmail}, a password reset email will be sent.`
      );
    } catch (error) {
      console.error("Reset password error:", error);

      if (error?.code === "auth/user-not-found") {
        setMessage(
          `If an account exists for ${normalizedEmail}, a password reset email will be sent.`
        );
      } else {
        setError(getAuthErrorMessage(error));
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Resend an account verification email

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

      const userCredential =
        await doSignInWithEmailAndPassword(
          normalizedEmail,
          password
        );

      const user = userCredential.user;

      await user.reload();

      // Avoid sending another verification email
      // when the account has already been verified.

      if (user.emailVerified) {
        await doSignOut();

        setMessage(
          "Your email address is already verified. You can sign in to your account."
        );

        return;
      }

      await sendEmailVerification(user);
      await doSignOut();

      persistRememberedEmail(normalizedEmail);

      setMessage(
        `Verification email sent to ${normalizedEmail}. Please also check your spam or promotions folders.`
      );
    } catch (error) {
      console.error("Resend verification error:", error);

      try {
        await doSignOut();
      } catch (signOutError) {
        console.error("Sign out failed:", signOutError);
      }

      setError(getAuthErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  // Handle changes between sign-in and registration

  const handleModeChange = (nextMode) => {
    if (isLoading) return;

    setMode(nextMode);
    setError("");
    setMessage("");
    setPassword("");
    setConfirmPassword("");
  };

  // Handle remembered email preferences

  const handleRememberMeChange = (e) => {
    const checked = e.target.checked;

    setRememberMe(checked);

    if (!checked) {
      localStorage.removeItem(REMEMBER_ME_KEY);
      localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  };

  // Shared input styling

  const inputClass =
    "w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all text-base";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-muted/50 to-background px-4 py-10 sm:py-12">
      <div className="w-full max-w-sm sm:max-w-md">
        <div className="bg-card rounded-xl shadow-xl p-6 sm:p-10 border border-border">

          {/* Platform branding */}

          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 bg-primary/10 rounded-full mb-4">
              <Church
                size={26}
                className="text-primary"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
              Church Management System
            </h1>

            <p className="mt-2 text-sm text-muted-foreground">
              {mode === "signup"
                ? "Create your account"
                : "Sign in to your account"}
            </p>
          </div>

          {/* Authentication mode selector */}

          <div className="flex mb-6 rounded-lg border border-border overflow-hidden">
            {[
              { id: "signin", label: "Sign In" },
              { id: "signup", label: "Create Account" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={isLoading}
                aria-pressed={mode === item.id}
                onClick={() => handleModeChange(item.id)}
                className={`flex-1 py-2.5 sm:py-3 text-sm font-semibold transition-colors disabled:opacity-60 ${
                  mode === item.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Authentication form */}

          <form
            onSubmit={handleSubmit}
            className="space-y-4 sm:space-y-5"
          >
            {/* Email address */}

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-semibold text-foreground mb-1.5 sm:mb-2"
              >
                Email Address
              </label>

              <div className="relative">
                <Mail
                  size={15}
                  aria-hidden="true"
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                />

                <input
                  id="email"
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

            {/* Password */}

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-semibold text-foreground mb-1.5 sm:mb-2"
              >
                Password
              </label>

              <div className="relative">
                <Lock
                  size={15}
                  aria-hidden="true"
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                />

                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pl-10`}
                  disabled={isLoading}
                  placeholder="Enter your password"
                  autoComplete={
                    mode === "signup"
                      ? "new-password"
                      : "current-password"
                  }
                />
              </div>
            </div>

            {/* Confirm password for registration */}

            {mode === "signup" && (
              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-sm font-semibold text-foreground mb-1.5 sm:mb-2"
                >
                  Confirm Password
                </label>

                <div className="relative">
                  <Lock
                    size={15}
                    aria-hidden="true"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                  />

                  <input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) =>
                      setConfirmPassword(e.target.value)
                    }
                    className={`${inputClass} pl-10`}
                    disabled={isLoading}
                    placeholder="Confirm your password"
                    autoComplete="new-password"
                  />
                </div>
              </div>
            )}

            {/* Sign-in preferences and account recovery */}

            {mode === "signin" && (
              <>
                <label className="flex items-center gap-3 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={handleRememberMeChange}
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

            {/* Authentication error */}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 p-3.5 sm:p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm font-medium"
              >
                <AlertCircle
                  size={16}
                  className="shrink-0 mt-0.5"
                  aria-hidden="true"
                />

                <span>{error}</span>
              </div>
            )}

            {/* Authentication success message */}

            {message && (
              <div
                role="status"
                className="flex items-start gap-3 p-3.5 sm:p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm font-medium"
              >
                <CheckCircle
                  size={16}
                  className="shrink-0 mt-0.5"
                  aria-hidden="true"
                />

                <span>{message}</span>
              </div>
            )}

            {/* Submit button */}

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

          {/* Form footer */}

          <div className="mt-6 sm:mt-8 pt-5 sm:pt-6 border-t border-border">
            <p className="text-center text-xs text-muted-foreground">
              {mode === "signup"
                ? "Create an account to get started"
                : "Enter your details to continue"}
            </p>
          </div>
        </div>

        {/* Platform copyright */}

        <p className="text-center text-xs text-muted-foreground mt-5 sm:mt-6">
          © {new Date().getFullYear()} Church Management System.
          All rights reserved.
        </p>
      </div>
    </div>
  );
};

export default LoginPage;