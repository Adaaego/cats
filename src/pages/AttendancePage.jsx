import { validMemberSex } from "../Lib/attendanceFields";
import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import { Church, LogOut, UserPlus, X } from "lucide-react";
import { auth } from "../firebase/firebase";
import { useAuth } from "../firebase/authContext";
import { useOrganization } from "../firebase/organizationContext";
import { members as memberService } from "../Lib/memberService";
import { BirthdayPicker, MemberSexPicker } from "../components/MembersTab";
import { AttendanceHistory } from "../components/AttendanceTab";
import AttendanceSessions from "../components/AttendanceSessions";

const emptyMember = { fullName: "", phoneNumber: "", birthday: "", sex: "", status: "active" };
const inputClass = "w-full rounded-lg border border-input bg-background px-3 py-3 text-sm";
const primaryClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";

export default function AttendancePage() {
  const workspace = useOrganization();
  const { authUser } = useAuth();
  // Remount on account or parish changes so local form state never crosses workspaces.
  return <AttendanceWorkspace key={`${authUser?.uid}:${workspace.organizationId}`} workspace={workspace} />;
}

function AttendanceWorkspace({ workspace }) {
  const [tab, setTab] = useState("take");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyMember);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const canAdd = workspace.can("members.create");

  async function addMember(event) {
    event.preventDefault();
    if (!canAdd || saving) return;
    setError("");
    setMessage("");
    if (!form.fullName.trim() || !form.phoneNumber.trim() || !validMemberSex(form.sex)) {
      setError("Enter the member’s name, phone number and sex.");
      return;
    }
    setSaving(true);
    try {
      await memberService.add(workspace, form);
      setForm(emptyMember);
      setShowForm(false);
      setMessage("Member added successfully.");
    } catch (err) {
      setError(err.message || "Unable to add member.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    // Safari can use the document background behind its status bar.
    // Match it to the header and restore the previous colours on exit.
    const root = document.documentElement;
    const body = document.body;
    const header = document.getElementById("attendance-header");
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
      <header id="attendance-header" className="border-b border-border bg-card" style={{paddingTop:"env(safe-area-inset-top, 0px)"}}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-4">
          {workspace.logoUrl ? <img src={workspace.logoUrl} alt="Parish logo" className="size-12 shrink-0 object-contain" /> : <Church className="size-10 shrink-0 text-primary" />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{workspace.organization?.name}</p>
            <p className="text-xs text-muted-foreground">Attendance workspace</p>
          </div>
          <button type="button" disabled={saving} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm" onClick={() => signOut(auth).catch(err => setError(err.message))}><LogOut size={16} /> Logout</button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="page-heading">Attendance</h1>
          {canAdd && <button type="button" className={primaryClass} disabled={saving} onClick={() => { setShowForm(!showForm); setError(""); setMessage(""); }}><UserPlus size={17} /> Add Member</button>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {message && <p role="status" className="text-sm text-success">{message}</p>}
        {showForm && canAdd && <form onSubmit={addMember} className="surface-card space-y-4 p-4">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Add Member</h2><button type="button" aria-label="Close member form" disabled={saving} onClick={() => setShowForm(false)}><X size={20} /></button></div>
          <label className="block text-sm">Full Name<input className={inputClass} required disabled={saving} value={form.fullName} onChange={e => setForm(old => ({ ...old, fullName: e.target.value }))} /></label>
          <label className="block text-sm">Phone Number<input className={inputClass} type="tel" required disabled={saving} value={form.phoneNumber} onChange={e => setForm(old => ({ ...old, phoneNumber: e.target.value }))} /></label>
          <MemberSexPicker value={form.sex} disabled={saving} onChange={sex => setForm(old => ({ ...old, sex }))} />
          <BirthdayPicker value={form.birthday} disabled={saving} onChange={birthday => setForm(old => ({ ...old, birthday }))} />
          <button className={primaryClass} disabled={saving}>{saving ? "Saving…" : "Save Member"}</button>
        </form>}
        <nav aria-label="Attendance sections" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {[["take", "Take Attendance"], ["history", "Attendance Register"]].map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`rounded-lg px-2 py-3 text-sm font-semibold transition-colors duration-200 ${tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{label}</button>)}
        </nav>
        <style>{`@keyframes attendance-enter { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } } @media (prefers-reduced-motion: no-preference) { .attendance-enter { animation: attendance-enter 180ms ease-out; } }`}</style>
        <div key={tab} className="attendance-enter">{tab === "take" ? <AttendanceSessions /> : <AttendanceHistory compact />}</div>
      </main>
    </div>
  );
}
