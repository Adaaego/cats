import { useEffect, useMemo, useState } from "react";
import { Search, CheckCircle2, Circle, CalendarCheck, Save } from "lucide-react";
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

  const presentCount = presentMembers.length;
  const absentCount = members.length - presentCount;
  const attendanceRate = members.length > 0 ? Math.round((presentCount / members.length) * 100) : 0;

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-gray-400">
            St. Monica · Baatsona Parish
          </p>
          <h2
            className="text-[2rem] font-bold leading-none tracking-tight"
            style={{ color: "#033E73" }}
          >
            Attendance
          </h2>
          <div className="flex items-center gap-1.5 text-xs text-gray-400 font-medium">
            <CalendarCheck size={12} strokeWidth={2} />
            {todayLabel}
          </div>
        </div>
        <button
          onClick={handleCloseAttendance}
          disabled={isClosingAttendance || !members.length}
          className="inline-flex items-center gap-2 px-5 h-10 rounded-lg font-semibold text-sm text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          style={{ background: "#033E73" }}
        >
          <Save size={13} strokeWidth={2.5} />
          {isClosingAttendance ? "Saving…" : "Close Attendance"}
        </button>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 rounded-xl overflow-hidden border border-gray-200 bg-white shadow-sm">
        {[
          { label: "Total", value: members.length },
          { label: "Present", value: presentCount, blue: true },
          { label: "Absent", value: absentCount },
        ].map(({ label, value, blue }, i) => (
          <div
            key={label}
            className="flex flex-col items-center py-4 gap-0.5"
            style={{ borderRight: i < 2 ? "1px solid #e5e7eb" : "none" }}
          >
            <span
              className="text-2xl font-bold tabular-nums"
              style={{ color: blue ? "#033E73" : "#111827" }}
            >
              {value}
            </span>
            <span className="text-[11px] font-medium text-gray-400 uppercase tracking-widest">
              {label}
            </span>
          </div>
        ))}
      </div>

      {/* Progress bar */}
      {members.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="text-xs text-gray-400 uppercase tracking-widest font-medium">
              Attendance rate
            </span>
            <span className="text-xs font-bold tabular-nums" style={{ color: "#033E73" }}>
              {attendanceRate}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500 ease-out"
              style={{ width: `${attendanceRate}%`, background: "#033E73" }}
            />
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search
          size={14}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
          strokeWidth={2.2}
        />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search members…"
          className="w-full h-11 pl-10 pr-4 rounded-lg border border-gray-200 bg-white text-gray-800 placeholder-gray-400 text-sm outline-none transition-all"
          onFocus={(e) => (e.target.style.borderColor = "#033E73")}
          onBlur={(e) => (e.target.style.borderColor = "#e5e7eb")}
        />
      </div>

      {/* Member list */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        {loading ? (
          <div className="divide-y divide-gray-100">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3.5">
                <div className="h-[18px] w-[18px] rounded-full bg-gray-100 animate-pulse" />
                <div className="h-3 w-32 rounded-md bg-gray-100 animate-pulse" />
              </div>
            ))}
          </div>
        ) : filteredMembers.length === 0 ? (
          <p className="text-center text-sm text-gray-400 py-14 px-4">
            {members.length === 0
              ? "No active members yet. Add members before taking attendance."
              : "No members match your search."}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {filteredMembers.map((member) => {
              const isPresent = presentMemberIds.includes(member.id);
              return (
                <li
                  key={member.id}
                  onClick={() => toggle(member.id)}
                  className="flex items-center justify-between px-4 py-3.5 cursor-pointer select-none transition-colors hover:bg-gray-50"
                  style={{ background: isPresent ? "#f0f5fb" : undefined }}
                >
                  <div className="flex items-center gap-3">
                    {isPresent ? (
                      <CheckCircle2
                        size={18}
                        strokeWidth={2.2}
                        style={{ color: "#033E73", flexShrink: 0 }}
                      />
                    ) : (
                      <Circle
                        size={18}
                        strokeWidth={1.8}
                        className="text-gray-300 shrink-0"
                      />
                    )}
                    <span
                      className="text-sm font-medium"
                      style={{ color: isPresent ? "#033E73" : "#374151" }}
                    >
                      {member.fullName}
                    </span>
                  </div>
                  {isPresent && (
                    <span
                      className="text-[10px] font-semibold uppercase tracking-widest px-2 py-0.5 rounded-full"
                      style={{ background: "#dbeafe", color: "#033E73" }}
                    >
                      Present
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Success message */}
      {successMessage && (
        <div
          className="rounded-xl px-4 py-3.5 text-sm font-medium flex items-center gap-2"
          style={{
            background: "#f0f5fb",
            border: "1px solid #bfdbfe",
            color: "#033E73",
          }}
        >
          <CheckCircle2 size={15} className="shrink-0" strokeWidth={2.2} />
          {successMessage}
        </div>
      )}
    </div>
  );
}