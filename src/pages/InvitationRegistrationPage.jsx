import { useEffect, useState, useRef } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { Church, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "../components/ui/Button";
import { validateInvitationToken, acceptInvitation } from "../Lib/invitationService";
import { getRoleLabel, getAccessLevelLabel, getRoleRoute } from "../Lib/accessConfig";

import { auth } from "../firebase/firebase";
import { useAuth } from "../firebase/authContext";
import { doCreateWithEmailAndPassword, doSignInWithEmailAndPassword, doSendEmailVerification, doSignOut } from "../firebase/authMethods";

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
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [resume, setResume] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const activating = useRef(false);
  const navigate = useNavigate();
  const { authUser, hasAccess, role, isLoading } = useAuth();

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
          if (activating.current && reason === "used") return;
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

  const matching = !!authUser && !!invitation && authUser.email?.toLowerCase() === invitation.email;
  useEffect(() => {
    if (accepted && hasAccess && !isLoading) navigate(getRoleRoute(role), { replace: true });
  }, [accepted, hasAccess, isLoading, role, navigate]);

  // Check verification while the page is visible; the server validates again.
  useEffect(() => {
    if (!matching || !name.trim() || busy || accepted || (hasAccess && !activating.current)) return;
    let stopped = false;
    const check = async () => {
      if (stopped || activating.current || document.hidden) return;
      const user = auth.currentUser;
      if (!user || user.uid !== authUser.uid) return;
      activating.current = true;
      try {
        await user.reload();
        if (!user.emailVerified || stopped || auth.currentUser?.uid !== user.uid) return;
        await user.getIdToken(true);
        await acceptInvitation(token, name.trim());
        if (auth.currentUser?.uid === user.uid) { setAccepted(true); setFailure(""); }
      } catch (error) {
        if (!stopped) setFailure(error.message || "Activation failed. Retrying automatically.");
      } finally { activating.current = false; }
    };
    const timer = setInterval(check, 5000);
    window.addEventListener("focus", check);
    check();
    return () => { stopped = true; clearInterval(timer); window.removeEventListener("focus", check); };
  }, [matching, name, busy, accepted, hasAccess, authUser?.uid, token]);

  async function submit(event) {
    event.preventDefault();
    if (busy || !invitation || auth.currentUser) return;
    setFailure("");
    if (!name.trim() || (!resume && (password.length < 6 || password !== confirm))) {
      setFailure("Enter your name and matching passwords of at least six characters."); return;
    }
    setBusy(true);
    try {
      await validateInvitationToken(token);
      const credential = await (resume ? doSignInWithEmailAndPassword : doCreateWithEmailAndPassword)(invitation.email, password);
      setPassword(""); setConfirm("");
      if (!credential.user.emailVerified) {
        await doSendEmailVerification(credential.user);
        setMessage("Verification email sent. Open the link and return here.");
      }
    } catch (error) {
      if (error.code === "auth/email-already-in-use") setResume(true);
      setFailure(error.message);
    } finally { setBusy(false); }
  }

  async function resend() {
    setBusy(true); setFailure("");
    try { await doSendEmailVerification(); setMessage("Verification email sent."); }
    catch (error) { setFailure(error.message); }
    finally { setBusy(false); }
  }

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
          {accepted ? (<p role="status" className="text-center">Account activated. Opening your dashboard…</p>) : !current ? (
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
              {failure && <p role="alert" className="mb-3 text-sm text-destructive">{failure}</p>}
              {message && <p role="status" className="mb-3 text-sm">{message}</p>}
              {isLoading && !authUser ? <p>Checking account…</p> : authUser && !matching ? (
                <div className="space-y-3"><p>Sign out of your current account to continue.</p><Button onClick={doSignOut}>Sign out</Button></div>
              ) : matching ? (
                <div className="space-y-4">
                  <label className="block text-sm font-semibold">Full name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} className={`${inputClass} mt-1`} /></label>
                  {hasAccess ? <Link to={getRoleRoute(role)}>Open existing account</Link> : <><p>Verify your email and return to this page. Activation will continue automatically once your name is entered.</p><Button disabled={busy} onClick={resend} className="w-full">Resend verification email</Button></>}
                  <Button disabled={busy} onClick={doSignOut} className="w-full">Sign out</Button>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-4">
                  <label className="block text-sm font-semibold">Full name<input required maxLength={150} value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} mt-1`} /></label>
                  <label className="block text-sm font-semibold">Email address<input readOnly type="email" value={invitation.email} className={`${inputClass} mt-1`} /></label>
                  <label className="block text-sm font-semibold">Password<input required type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} mt-1`} /></label>
                  {!resume && <label className="block text-sm font-semibold">Confirm password<input required type={showPassword ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${inputClass} mt-1`} /></label>}
                  <label className="text-sm"><input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} /> Show password</label>
                  <Button disabled={busy} type="submit" className="w-full">{resume ? "Sign in and continue" : "Create account"}</Button>
                  <button type="button" onClick={() => setResume(!resume)} className="text-sm text-primary">{resume ? "Create a new account" : "Already registered? Continue registration"}</button>
                </form>
              )}
            </>
          )}
          <footer className="mt-6 border-t border-border pt-5 text-center text-sm"><Link to="/login" className="text-primary hover:underline">Back to sign in</Link></footer>
        </div>
      </div>
    </main>
  );
}
