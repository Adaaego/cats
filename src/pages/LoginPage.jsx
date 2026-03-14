import { useState } from "react";
import { Church, Mail, Lock, CheckCircle, AlertCircle } from "lucide-react";
import { Button } from "../components/ui/Button";

const LoginPage = () => {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setIsLoading(true);

    setTimeout(() => {
      if (!email || !password) {
        setError("Please enter your email and password.");
        setIsLoading(false);
        return;
      }

      if (mode === "signup") {
        if (!confirmPassword) {
          setError("Please confirm your password.");
          setIsLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setError("Passwords do not match.");
          setIsLoading(false);
          return;
        }
        setMessage("Account created successfully. No authentication is connected yet.");
      } else {
        setMessage("Signed in successfully. No authentication is connected yet.");
      }

      setIsLoading(false);
    }, 500);
  };

  const inputClass =
    "w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-muted/50 to-background px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-card rounded-xl shadow-xl p-10 border border-border">

          {/* ── Brand header ── */}
          <div className="text-center mb-10">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-primary/10 rounded-full mb-4">
              <Church size={30} className="text-primary" strokeWidth={1.8} />
            </div>
            <h1 className="text-4xl font-bold text-foreground">ST. MONICA</h1>
            <p className="text-foreground font-semibold mt-1">Anglican Church</p>
            <p className="text-muted-foreground text-sm mt-3">Management System</p>
          </div>

          {/* ── Mode toggle ── */}
          <div className="flex mb-6 rounded-lg border border-border overflow-hidden">
            {[
              { id: "signin", label: "Sign In"        },
              { id: "signup", label: "Create Account" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => { setMode(m.id); setError(""); setMessage(""); }}
                className={`flex-1 py-3 text-sm font-semibold transition-colors ${
                  mode === m.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* ── Form ── */}
          <form onSubmit={handleSubmit} className="space-y-5">

            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">
                Email Address
              </label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`${inputClass} pl-10`}
                  disabled={isLoading}
                  placeholder="your.email@example.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">
                Password
              </label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pl-10`}
                  disabled={isLoading}
                  placeholder="Enter your password"
                />
              </div>
            </div>

            {mode === "signup" && (
              <div>
                <label className="block text-sm font-semibold text-foreground mb-2">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`${inputClass} pl-10`}
                    disabled={isLoading}
                    placeholder="Confirm your password"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm font-medium">
                <AlertCircle size={16} className="flex-shrink-0" />
                {error}
              </div>
            )}

            {message && (
              <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm font-medium">
                <CheckCircle size={16} className="flex-shrink-0" />
                {message}
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full px-4 py-3 text-base mt-1"
            >
              {isLoading
                ? mode === "signup" ? "Creating Account..." : "Signing In..."
                : mode === "signup" ? "Create Account"     : "Sign In"}
            </Button>

          </form>

          <div className="mt-8 pt-6 border-t border-border">
            <p className="text-center text-xs text-muted-foreground">
              {mode === "signup"
                ? "Create an account to get started"
                : "Enter your details to continue"}
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground mt-6">
          © 2026 St Monica's Anglican Church. All rights reserved.
        </p>
      </div>
    </div>
  );
};

export default LoginPage;
