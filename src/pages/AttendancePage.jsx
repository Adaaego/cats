import { useEffect, useMemo, useState } from "react";
import { Search, CheckCircle2, Circle, CalendarCheck, Save, Users, UserCheck } from "lucide-react";
import { members as memberService } from "../Lib/memberService";
import { submitAttendanceRecord } from "../Lib/Upload";

export default function AttendancePage() {
  const [members, setMembers] = useState(() => memberService.getCached?.() || []);
  const [loading, setLoading] = useState(() => !(memberService.hasLoaded?.() ?? false));
  const [presentMemberIds, setPresentMemberIds] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isClosingAttendance, setIsClosingAttendance] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    const unsubscribe = memberService.subscribe(
      (list) => {
        setMembers(list.filter((m) => m.status !== "inactive"));
        setLoading(false);
      },
      (error) => {
        console.error("Error loading members:", error);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => m.fullName?.toLowerCase().includes(q));
  }, [members, searchTerm]);

  const presentMembers = useMemo(
    () => members.filter((m) => presentMemberIds.includes(m.id)),
    [members, presentMemberIds]
  );

  const toggle = (id) => {
    setSuccessMessage("");
    setPresentMemberIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCloseAttendance = async () => {
    if (!members.length) return;
    setIsClosingAttendance(true);
    setSuccessMessage("");
    try {
      await submitAttendanceRecord({ members, presentMemberIds });
      setSuccessMessage(
        `Done — ${presentMembers.length} present, ${members.length - presentMembers.length} absent.`
      );
      setPresentMemberIds([]);
    } catch (err) {
      console.error("Failed to close attendance:", err);
    } finally {
      setIsClosingAttendance(false);
    }
  };

  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Attendance</h2>
          <div className="flex items-center gap-1.5 mt-1 text-sm text-muted-foreground">
            <CalendarCheck size={13} />
            {todayLabel}
          </div>
        </div>
        <button
          onClick={handleCloseAttendance}
          disabled={isClosingAttendance || !members.length}
          className="inline-flex items-center gap-2 px-4 h-10 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold text-sm transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
        >
          <Save size={14} />
          {isClosingAttendance ? "Saving..." : "Close"}
        </button>
      </div>

      {/* Stat chips */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground bg-card border border-border rounded-full px-3 py-1.5">
          <Users size={13} />
          <span className="font-medium">{members.length} total</span>
        </div>
        <div className="flex items-center gap-1.5 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-3 py-1.5">
          <UserCheck size={13} />
          <span className="font-medium">{presentMembers.length} present</span>
        </div>
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground bg-card border border-border rounded-full px-3 py-1.5">
          <span className="font-medium">{members.length - presentMembers.length} absent</span>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by name..."
          className="w-full h-11 pl-10 pr-4 rounded-lg border border-border bg-card text-foreground placeholder-muted-foreground outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all text-sm"
        />
      </div>

      {/* Member list */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        {loading ? (
          <div className="divide-y divide-border">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3.5">
                <div className="h-5 w-5 rounded-full bg-muted animate-pulse" />
                <div className="h-4 w-36 rounded bg-muted animate-pulse" />
              </div>
            ))}
          </div>
        ) : filteredMembers.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-12 px-4">
            {members.length === 0
              ? "No active members yet. Add members before taking attendance."
              : "No members match your search."}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {filteredMembers.map((member) => {
              const isPresent = presentMemberIds.includes(member.id);
              return (
                <li
                  key={member.id}
                  onClick={() => toggle(member.id)}
                  className={`flex items-center gap-3 px-4 py-3.5 cursor-pointer transition-colors select-none ${
                    isPresent
                      ? "bg-emerald-50/60 hover:bg-emerald-50"
                      : "hover:bg-muted/30"
                  }`}
                >
                  {isPresent ? (
                    <CheckCircle2 size={20} className="text-emerald-500 shrink-0" />
                  ) : (
                    <Circle size={20} className="text-muted-foreground/50 shrink-0" />
                  )}
                  <span
                    className={`text-sm font-medium transition-colors ${
                      isPresent ? "text-emerald-800" : "text-foreground"
                    }`}
                  >
                    {member.fullName}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Success message */}
      {successMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          {successMessage}
        </div>
      )}
    </div>
  );
}