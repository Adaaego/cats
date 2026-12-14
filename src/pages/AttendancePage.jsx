import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import { Church, LogOut, Search, UserPlus, X } from "lucide-react";
import { auth } from "../firebase/firebase";
import { useAuth } from "../firebase/authContext";
import { useOrganization } from "../firebase/organizationContext";
import { members as memberService } from "../Lib/memberService";
import { BirthdayPicker } from "../components/MembersTab";
import AttendanceTab from "../components/AttendanceTab";

const emptyMember = { fullName: "", phoneNumber: "", birthday: "", status: "active" };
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
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyMember);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const canAdd = workspace.can("members.create");

  useEffect(() => memberService.subscribe(workspace, list => {
    setMembers(list.filter(member => member.status !== "inactive"));
    setLoading(false);
    setLoadError("");
  }, err => {
    console.error("Unable to load parish members:", err);
    setLoadError("Unable to load members. Check your connection and parish access.");
    setLoading(false);
  }), [workspace.organizationId]);

  async function addMember(event) {
    event.preventDefault();
    if (!canAdd || saving) return;
    setError("");
    setMessage("");
    if (!form.fullName.trim() || !form.phoneNumber.trim()) {
      setError("Enter the member's name and phone number.");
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

  const visibleMembers = members.filter(member =>
    (member.fullName || "").toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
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
        <div className="flex justify-end">
          {canAdd && <button type="button" className={primaryClass} disabled={saving} onClick={() => { setShowForm(!showForm); setError(""); setMessage(""); }}><UserPlus size={17} /> Add Member</button>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {message && <p role="status" className="text-sm text-success">{message}</p>}
        {showForm && canAdd && <form onSubmit={addMember} className="surface-card space-y-4 p-4">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Add Member</h2><button type="button" aria-label="Close member form" disabled={saving} onClick={() => setShowForm(false)}><X size={20} /></button></div>
          <label className="block text-sm">Full Name<input className={inputClass} required disabled={saving} value={form.fullName} onChange={e => setForm(old => ({ ...old, fullName: e.target.value }))} /></label>
          <label className="block text-sm">Phone Number<input className={inputClass} type="tel" required disabled={saving} value={form.phoneNumber} onChange={e => setForm(old => ({ ...old, phoneNumber: e.target.value }))} /></label>
          <BirthdayPicker value={form.birthday} disabled={saving} onChange={birthday => setForm(old => ({ ...old, birthday }))} />
          <button className={primaryClass} disabled={saving}>{saving ? "Saving…" : "Save Member"}</button>
        </form>}
        <nav aria-label="Attendance sections" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {[["take", "Take Attendance"], ["history", "Attendance History"]].map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`rounded-lg px-2 py-3 text-sm font-semibold ${tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{label}</button>)}
        </nav>
        {tab === "history" ? <AttendanceTab /> : <section className="space-y-4">
          <h1 className="page-heading">Take Attendance</h1>
          {/* Session writes stay disabled until the shared lifecycle and rules are ready. */}
          <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Attendance recording will be enabled in the next update. You can register members and view attendance history now.</p>
          <div className="relative"><Search size={17} className="absolute left-3 top-3.5 text-muted-foreground" /><input aria-label="Search members" className={`${inputClass} pl-10`} placeholder="Search members…" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <div className="surface-card divide-y divide-border">
            {loading ? <p className="p-4 text-sm">Loading members…</p> : loadError ? <p role="alert" className="p-4 text-sm text-destructive">{loadError}</p> : visibleMembers.length ? visibleMembers.map(member => <div key={member.id} className="px-4 py-3 text-sm font-medium">{member.fullName}</div>) : <p className="p-4 text-sm text-muted-foreground">No members found.</p>}
          </div>
        </section>}
      </main>
    </div>
  );
}
