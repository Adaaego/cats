import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import { Church, LogOut } from "lucide-react";
import { auth } from "../firebase/firebase";
import { useAuth } from "../firebase/authContext";
import { useOrganization } from "../firebase/organizationContext";

export default function DataEntryPage() {
  const workspace = useOrganization();
  const { authUser, userProfile } = useAuth();
  return <DataEntryWorkspace key={`${authUser?.uid}:${workspace.organizationId}`} workspace={workspace} name={userProfile?.displayName || authUser?.displayName || authUser?.email} />;
}

function DataEntryWorkspace({ workspace, name }) {
  const [tab, setTab] = useState("entry");
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const canCreate = workspace.can("finance.create");

  async function logout() {
    setSigningOut(true);
    setError("");
    try {
      await signOut(auth);
    } catch (err) {
      setError(err.message || "Unable to sign out. Please try again.");
      setSigningOut(false);
    }
  }

  useEffect(() => {
    // Safari can use the document background behind its status bar.
    // Match it to the header and restore the previous colours on exit.
    const root = document.documentElement;
    const body = document.body;
    const header = document.getElementById("data-entry-header");
    if (!header) return;

    const previousRoot = root.style.backgroundColor;
    const previousBody = body.style.backgroundColor;
    let meta = document.querySelector('meta[name="theme-color"]');
    const created = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    const previousTheme = meta.getAttribute("content");
    const color = getComputedStyle(header).backgroundColor;
    root.style.backgroundColor = color;
    body.style.backgroundColor = color;
    meta.content = color;

    return () => {
      root.style.backgroundColor = previousRoot;
      body.style.backgroundColor = previousBody;
      if (created) meta.remove();
      else if (previousTheme === null) meta.removeAttribute("content");
      else meta.content = previousTheme;
    };
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header id="data-entry-header" className="border-b border-border bg-card" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-4">
          {workspace.logoUrl ? <img src={workspace.logoUrl} alt="Parish logo" className="size-12 shrink-0 object-contain" /> : <Church className="size-10 shrink-0 text-primary" />}
          <div className="min-w-0 flex-1">
            <p className="break-words font-semibold">{workspace.organization?.name}</p>
            <p className="text-xs text-muted-foreground">Data Entry workspace</p>
          </div>
          <button type="button" disabled={signingOut} onClick={logout} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50"><LogOut size={16} /> Logout</button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        <div>
          <h1 className="page-heading">Record Keeping</h1>
          <p className="mt-1 break-words text-sm text-muted-foreground">Signed in as {name}</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <nav aria-label="Record keeping sections" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {[["entry", "New Entry"], ["history", "Recent Records"]].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`rounded-lg px-2 py-3 text-sm font-semibold transition-colors ${tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{label}</button>
          ))}
        </nav>
        {/* Keep financial forms unmounted until their submission rules are ready. */}
        <section className="surface-card space-y-2 p-5" aria-live="polite">
          <h2 className="font-semibold">{tab === "entry" ? "Record an entry" : "Recent records"}</h2>
          <p className="text-sm text-muted-foreground">{tab === "entry" ? (canCreate ? "Your workspace is active. Record-taking forms are not available yet." : "Your account has read-only access.") : "Submission history is not available yet."}</p>
        </section>
      </main>
    </div>
  );
}
