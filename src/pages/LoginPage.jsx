import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "./login.css";

import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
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
  getDoc,
} from "firebase/firestore";

import { db } from "../firebase/firebase";

import {
  doSignInWithEmailAndPassword,
  doSignOut,
  doResetPassword,
} from "../firebase/authMethods";

import {
  ROLES,
  ACCOUNT_STATUS,
  getRoleRoute,
  isValidRole,
  isPlatformOwner,
} from "../Lib/accessConfig";

// Keep the existing storage keys so the branding change does not discard
// emails that users previously chose to remember. Passwords are never stored here.
const REMEMBER_ME_KEY = "st_monica_remember_me";
const REMEMBERED_EMAIL_KEY = "st_monica_remembered_email";

const LoginPage = () => {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const isLoading = pendingAction !== null;

  // Scope the browser tab title to sign-in; restore the previous title on exit.
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Sign in | Emble";
    return () => { document.title = previousTitle; };
  }, []);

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

  // Handle account sign-in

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

    try {
      setPendingAction("sign-in");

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

      // Refresh the authentication token to confirm email verification.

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

      // Verify the platform owner using the configured Firebase UID
      // and the existing account permissions.

      if (
        profile.role === ROLES.PLATFORM_OWNER &&
        !isPlatformOwner(user, profile)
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
      setPendingAction(null);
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
      setPendingAction("reset");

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
      setPendingAction(null);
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
      setPendingAction("resend");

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
      setPendingAction(null);
    }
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

  // Keep feedback specific to the clicked action; resetting a password is not
  // a sign-in attempt, even though both use the same busy-state guard.
  const submitLabel = pendingAction === "sign-in" ? "Signing in…" : "Sign in";

  return (
    <div className="emble-login">
      <header className="emble-login-header">
        <div className="emble-login-header-inner">
          <Link to="/" className="emble-login-logo" aria-label="Emble home">
            <img src="/emble-logo.png" alt="Emble" width={1041} height={458} />
          </Link>
          <Link to="/" className="emble-login-back">
            <ArrowLeft size={15} aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </header>

      <main className="emble-login-main">
        <section className="emble-login-card" aria-labelledby="login-heading">
          <div className="emble-login-heading">
            <h1 id="login-heading">Welcome back.</h1>
            <p>Sign in to your Emble workspace.</p>
          </div>

          <form onSubmit={handleSubmit} className="emble-login-form">
            <div className="emble-login-field">
              <label htmlFor="email">Email address</label>
              <div className="emble-login-input">
                <Mail size={18} strokeWidth={1.7} aria-hidden="true" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isLoading}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </div>

            <div className="emble-login-field">
              <div className="emble-login-label-row">
                <label htmlFor="password">Password</label>
                <button
                  type="button"
                  className="emble-login-text-button"
                  onClick={handleForgotPassword}
                  disabled={isLoading}
                >
                  {pendingAction === "reset" ? "Sending…" : "Forgot password?"}
                </button>
              </div>
              <div className="emble-login-input">
                <Lock size={18} strokeWidth={1.7} aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="emble-login-password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                  disabled={isLoading}
                >
                  {showPassword ? (
                    <EyeOff size={18} strokeWidth={1.7} aria-hidden="true" />
                  ) : (
                    <Eye size={18} strokeWidth={1.7} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <label className="emble-login-remember">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={handleRememberMeChange}
                disabled={isLoading}
              />
              <span>Remember my email</span>
            </label>

            {error && (
              <div role="alert" className="emble-login-feedback emble-login-error">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {message && (
              <div role="status" className="emble-login-feedback emble-login-success">
                <CheckCircle size={18} aria-hidden="true" />
                <span>{message}</span>
              </div>
            )}

            <button
              type="submit"
              className="emble-login-submit"
              disabled={isLoading}
              aria-busy={pendingAction === "sign-in"}
            >
              {pendingAction === "sign-in" ? (
                <LoaderCircle className="emble-login-spinner" size={18} aria-hidden="true" />
              ) : null}
              <span>{submitLabel}</span>
              {pendingAction !== "sign-in" && <ArrowRight size={18} aria-hidden="true" />}
            </button>

            <div className="emble-login-recovery">
              <button
                type="button"
                className="emble-login-text-button"
                onClick={handleResendVerification}
                disabled={isLoading}
              >
                {pendingAction === "resend" ? "Sending verification email…" : "Resend verification email"}
              </button>
            </div>
          </form>

          <div className="emble-login-invitation">
            <p>Need an account?</p>
            <span>Contact your administrator for an invitation.</span>
          </div>
        </section>
      </main>

      <footer className="emble-login-footer">
        © {new Date().getFullYear()} Emble. All rights reserved.
      </footer>
    </div>
  );
};

export default LoginPage;
