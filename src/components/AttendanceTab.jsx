import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  CheckCircle,
  MinusCircle,
  XCircle,
} from "lucide-react";
import { members as memberService } from "../Lib/memberService";
import { subscribeToAttendanceWindow } from "../Lib/attendanceService";
import { exportAttendanceToCSV } from "../Lib/csvExports";

const SUNDAYS_PER_PAGE = 4;

// avoid the classic JS pitfall where "yyyy-mm-dd" parses as UTC midnight,
// then reading it back with getDate()/getDay() in a behind-UTC timezone
// rolls it back a day — keep every date as a local-time Date the whole way
const pad = (n) => String(n).padStart(2, "0");

const toDateStr = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const parseDateStr = (dateStr) => new Date(`${dateStr}T00:00:00`);

const snapToSunday = (dateStr) => {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() - d.getDay());
  return toDateStr(d);
};

export default function AttendanceTab() {
  const [members, setMembers] = useState(() => memberService.getCached?.() || []);
  const [weekPresence, setWeekPresence] = useState({});
  const [historyRecords, setHistoryRecords] = useState([]);
  const [anchorSunday, setAnchorSunday] = useState(() =>
    snapToSunday(toDateStr(new Date()))
  );
  const [loadingMembers, setLoadingMembers] = useState(
    () => !(memberService.hasLoaded?.() ?? false)
  );
  const [loadingAttendance, setLoadingAttendance] = useState(true);
  const [absenceFilter, setAbsenceFilter] = useState("all");

  const latestSunday = useMemo(() => snapToSunday(toDateStr(new Date())), []);

  // window of Sundays ending at the anchor — this is the only day attendance
  // gets taken, so each column here is a Sunday service, not a calendar day
  const sundayDates = useMemo(() => {
    const anchor = parseDateStr(anchorSunday);
    return Array.from({ length: SUNDAYS_PER_PAGE }, (_, i) => {
      const d = new Date(anchor);
      d.setDate(anchor.getDate() - (SUNDAYS_PER_PAGE - 1 - i) * 7);
      return toDateStr(d);
    });
  }, [anchorSunday]);

  useEffect(() => {
    const unsubscribe = memberService.subscribe(
      (list) => {
        setMembers(list.filter((m) => m.status !== "inactive"));
        setLoadingMembers(false);
      },
      (error) => {
        console.error("Error loading members:", error);
        setLoadingMembers(false);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    setLoadingAttendance(true);

    const unsubscribe = subscribeToAttendanceWindow(
      sundayDates[0],
      sundayDates[SUNDAYS_PER_PAGE - 1],
      ({ presenceMap }) => {
        setWeekPresence(presenceMap);
        setLoadingAttendance(false);
      },
      (error) => {
        console.error("Error loading weekly attendance:", error);
        setLoadingAttendance(false);
      }
    );

    return () => unsubscribe();
  }, [sundayDates]);

  useEffect(() => {
    const today = new Date();
    const start = new Date(today);
    start.setMonth(start.getMonth() - 3);

    const unsubscribe = subscribeToAttendanceWindow(
      toDateStr(start),
      toDateStr(today),
      ({ records }) => setHistoryRecords(records),
      (error) => console.error("Error loading attendance history:", error)
    );

    return () => unsubscribe();
  }, []);

  const goToPreviousSundays = () => {
    const d = parseDateStr(anchorSunday);
    d.setDate(d.getDate() - 7);
    setAnchorSunday(toDateStr(d));
  };

  const goToNextSundays = () => {
    const d = parseDateStr(anchorSunday);
    d.setDate(d.getDate() + 7);
    const next = toDateStr(d);
    setAnchorSunday(next > latestSunday ? latestSunday : next);
  };

  const handleDateChange = (e) => {
    const value = e.target.value;
    if (!value) return;
    const snapped = snapToSunday(value);
    setAnchorSunday(snapped > latestSunday ? latestSunday : snapped);
  };

  const isAtLatestSunday = anchorSunday >= latestSunday;

  const getMembersAbsentFor = (period) => {
    if (period === "all") return members;

    const cutoff = new Date();
    if (period === "2weeks") cutoff.setDate(cutoff.getDate() - 14);
    else if (period === "1month") cutoff.setMonth(cutoff.getMonth() - 1);
    else if (period === "3months") cutoff.setMonth(cutoff.getMonth() - 3);

    return members.filter((member) => {
      const lastPresentDate = historyRecords
        .filter(
          (r) =>
            Array.isArray(r.presentMemberIds) &&
            r.presentMemberIds.includes(member.id)
        )
        .map((r) => r.date)
        .sort()
        .pop();

      return !lastPresentDate || new Date(lastPresentDate) < cutoff;
    });
  };

  const displayedMembers =
    absenceFilter === "all" ? members : getMembersAbsentFor(absenceFilter);

  const filters = [
    { id: "all", label: "All" },
    { id: "2weeks", label: "2+ Weeks" },
    { id: "1month", label: "1+ Month" },
    { id: "3months", label: "3+ Months" },
  ];

  const loading = loadingMembers || loadingAttendance;

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading attendance records...
      </div>
    );
  }

  const rangeStart = parseDateStr(sundayDates[0]);
  const rangeEnd = parseDateStr(sundayDates[SUNDAYS_PER_PAGE - 1]);
  const rangeLabel = `${rangeStart.toLocaleDateString("en-US", { month: "short" })} ${rangeStart.getDate()} – ${rangeEnd.toLocaleDateString("en-US", { month: "short" })} ${rangeEnd.getDate()}, ${rangeEnd.getFullYear()}`;

  return (
    <div className="space-y-6 p-1">

      {/* Header */}
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">Sunday Attendance</h2>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">{rangeLabel}</p>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Live reflection of attendance already closed from the attendance page
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={goToPreviousSundays}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
          >
            <ChevronLeft size={15} /> Prev
          </button>

          <input
            type="date"
            value={anchorSunday}
            max={latestSunday}
            onChange={handleDateChange}
            className="px-3 py-2 border border-border rounded-lg text-sm text-foreground bg-card hover:border-primary transition-colors"
          />

          <button
            onClick={goToNextSundays}
            disabled={isAtLatestSunday}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next <ChevronRight size={15} />
          </button>

          <button
            onClick={() => exportAttendanceToCSV(displayedMembers, weekPresence, sundayDates)}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-sm"
          >
            <Download size={15} />
            <span className="hidden sm:inline">Export CSV</span>
            <span className="sm:hidden">Export</span>
          </button>
        </div>
      </div>

      {/* Absence filter */}
      <div>
        <h3 className="text-xs sm:text-sm font-semibold text-foreground mb-2 sm:mb-3">
          Filter by Absence
        </h3>
        <div className="flex gap-2 flex-wrap">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setAbsenceFilter(f.id)}
              className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg font-medium text-xs sm:text-sm transition-colors ${
                absenceFilter === f.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted text-foreground hover:bg-muted/80"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: "touch" }}>
          <table className="w-full" style={{ minWidth: "480px" }}>
            <thead>
              <tr className="bg-primary text-primary-foreground">
                <th
                  className="text-left px-4 py-3 font-semibold text-sm sticky left-0 z-10 bg-primary"
                  style={{ minWidth: "130px", maxWidth: "160px" }}
                >
                  Member
                </th>

                {sundayDates.map((dateStr) => (
                  <th
                    key={dateStr}
                    className="text-center px-2 py-3 font-semibold text-sm"
                    style={{ minWidth: "64px" }}
                  >
                    <div className="text-[10px] uppercase tracking-wider font-medium opacity-80">
                      {parseDateStr(dateStr).toLocaleDateString("en-US", { month: "short" })}
                    </div>
                    <div className="text-sm font-bold mt-0.5">
                      {parseDateStr(dateStr).getDate()}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {displayedMembers.length === 0 ? (
                <tr>
                  <td
                    colSpan={SUNDAYS_PER_PAGE + 1}
                    className="px-6 py-16 text-center text-muted-foreground text-sm"
                  >
                    {members.length === 0
                      ? "No active members found. Add members from the Members tab."
                      : "No members match the selected absence filter."}
                  </td>
                </tr>
              ) : (
                displayedMembers.map((member, idx) => {
                  const isOdd = idx % 2 !== 0;
                  const solidBg = isOdd ? "#f8fafc" : "#ffffff";

                  return (
                    <tr
                      key={member.id}
                      className="transition-colors hover:bg-muted/40"
                      style={{ background: solidBg }}
                    >
                      <td
                        className="px-4 py-3 font-medium text-foreground text-xs sticky left-0 z-10"
                        style={{
                          minWidth: "130px",
                          maxWidth: "160px",
                          background: solidBg,
                          borderRight: "1px solid #e2e8f0",
                        }}
                      >
                        <span className="block truncate">{member.fullName}</span>
                      </td>

                      {sundayDates.map((dateStr) => {
                        const dayRecord = weekPresence[dateStr];
                        const hasAttendanceRecord = !!dayRecord?.hasRecord;
                        const isPresent = dayRecord?.members?.[member.id] === true;
                        const isAbsent =
                          hasAttendanceRecord &&
                          dayRecord?.members?.[member.id] === false;

                        return (
                          <td key={dateStr} className="text-center px-2 py-2.5">
                            <div className="flex items-center justify-center">
                              {isPresent ? (
                                <CheckCircle size={20} strokeWidth={1.8} className="text-emerald-500" />
                              ) : isAbsent ? (
                                <XCircle size={20} strokeWidth={1.8} className="text-rose-400" />
                              ) : (
                                <MinusCircle size={20} strokeWidth={1.8} className="text-gray-300" />
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 sm:gap-6">
        {[
          { Icon: CheckCircle, cls: "text-emerald-500", label: "Present", desc: "Member was marked present" },
          { Icon: XCircle, cls: "text-rose-400", label: "Absent", desc: "Attendance closed, not present" },
          { Icon: MinusCircle, cls: "text-gray-300", label: "No Record", desc: "No record saved for that Sunday" },
        ].map(({ Icon, cls, label, desc }) => (
          <div key={label} className="flex items-center gap-2">
            <Icon size={18} strokeWidth={1.8} className={cls} />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-foreground">{label}</p>
              <p className="text-[10px] sm:text-xs text-muted-foreground hidden sm:block">{desc}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}