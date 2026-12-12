import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Church, AlertCircle, Loader2, Lock } from "lucide-react";
import { Button } from "../components/ui/Button";
import { validateInvitationToken } from "../Lib/invitationService";
import { getRoleLabel, getAccessLevelLabel } from "../Lib/accessConfig";

const errors = {
  revoked: ["Invitation revoked", "Contact your administrator for a new invitation."],
  replaced: ["Invitation replaced", "Please use your latest invitation link."],
  expired: ["Invitation expired", "Request a new invitation from your administrator."],
  used: ["Invitation already used", "Sign in to your existing account."],
  unavailable: ["Registration unavailable", "Contact your administrator for assistance."],
  invalid: ["Invalid invitation", "Check your link or request a new invitation."],
  network: ["Unable to check invitation", "We will retry automatically."],
};
const inputClass = "w-full rounded-lg border border-border bg-background px-4 py-3 text-foreground disabled:opacity-60";

export default function InvitationRegistrationPage() {
  const { token } = useParams();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  // Revalidate while visible without resetting the registration form.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let timer;
    let terminal = false;
    setResult(null);

    const check = async () => {
      if (cancelled || inFlight || terminal) return;
      clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      inFlight = true;
      try {
        const invitation = await validateInvitationToken(token);
        if (!cancelled) setResult({ token, attempt, invitation });
      } catch (error) {
        const reason = error?.details?.reason;
        const kind = Object.hasOwn(errors, reason) ? reason :
          error?.code === "functions/not-found" ? "invalid" : "network";
        if (!cancelled) {
          terminal = ["invalid", "revoked", "replaced", "expired", "used"].includes(kind);
          setResult({ token, attempt, kind });
        }
      } finally {
        inFlight = false;
        if (!cancelled && !terminal && document.visibilityState !== "hidden") {
          timer = setTimeout(check, 5000);
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") clearTimeout(timer);
      else check();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
    };
  }, [token, attempt]);

  const current = result?.token === token && result?.attempt === attempt ? result : null;
  const invitation = current?.invitation;
  const kind = current?.kind;

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-b from-muted/50 to-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="rounded-xl border border-border bg-card p-6 shadow-xl sm:p-10">
          {/* Platform and organisation branding */}
          <header className="mb-6 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-primary/10">
              {invitation?.organizationLogoUrl ? (
                <img src={invitation.organizationLogoUrl} alt="Organisation logo" referrerPolicy="no-referrer" className="h-full w-full object-contain" />
              ) : <Church className="text-primary" size={28} />}
            </div>
            <p className="text-sm text-muted-foreground">Church Management System</p>
            <h1 className="mt-2 text-2xl font-bold text-foreground">{invitation ? "You're invited!" : "Account invitation"}</h1>
          </header>
          {!current ? (
            <div role="status" className="flex items-center justify-center gap-2 py-8 text-muted-foreground"><Loader2 className="animate-spin" size={20} /> Checking your invitation…</div>
          ) : kind ? (
            <div role="alert" className="space-y-3 text-center">
              <AlertCircle className="mx-auto text-destructive" size={32} />
              <h2 className="font-semibold">{errors[kind][0]}</h2>
              <p className="text-sm text-muted-foreground">{errors[kind][1]}</p>
              {kind === "network" && <Button onClick={() => setAttempt((n) => n + 1)} className="w-full">Try again</Button>}
            </div>
          ) : (
            <>
              <div className="mb-5 rounded-lg border border-border bg-muted/50 p-4">
                <p className="text-xs text-muted-foreground">Joining</p>
                <h2 className="font-semibold">{invitation.organizationName}</h2>
                <p className="text-sm text-muted-foreground">{getRoleLabel(invitation.role)} · {getAccessLevelLabel(invitation.accessLevel)}</p>
              </div>
              {/* Preview only until secure account activation is implemented. */}
              <div className="space-y-4">
                <label className="block text-sm font-semibold">Full name<input disabled className={`${inputClass} mt-1`} placeholder="Enter your full name" /></label>
                <label className="block text-sm font-semibold">Email address<span className="relative mt-1 block"><input readOnly type="email" value={invitation.email} className={`${inputClass} pr-10`} /><Lock size={16} className="absolute right-3 top-4 text-muted-foreground" /></span></label>
                <label className="block text-sm font-semibold">Password<input disabled type="password" className={`${inputClass} mt-1`} placeholder="Create a password" /></label>
                <label className="block text-sm font-semibold">Confirm password<input disabled type="password" className={`${inputClass} mt-1`} placeholder="Confirm your password" /></label>
                <Button disabled type="button" className="w-full">Create account</Button>
                <p className="text-center text-xs text-muted-foreground">Invitation verified. Account registration is not yet enabled.</p>
              </div>
            </>
          )}
          <footer className="mt-6 border-t border-border pt-5 text-center text-sm"><Link to="/" className="text-primary hover:underline">Back to sign in</Link></footer>
        </div>
      </div>
    </main>
  );
}
