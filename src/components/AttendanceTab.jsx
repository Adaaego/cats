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

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export default function AttendanceTab() {
  const [members, setMembers] = useState(() => memberService.getCached?.() || []);
  const [weekPresence, setWeekPresence] = useState({});
  const [historyRecords, setHistoryRecords] = useState([]);
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [loadingMembers, setLoadingMembers] = useState(
    () => !(memberService.hasLoaded?.() ?? false)
  );
  const [loadingAttendance, setLoadingAttendance] = useState(true);
  const [absenceFilter, setAbsenceFilter] = useState("all");

  const getWeekDates = (dateStr) => {
    const date = new Date(dateStr);
    const sunday = new Date(date);
    sunday.setDate(date.getDate() - date.getDay());

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);
      return d.toISOString().split("T")[0];
    });
  };

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);

  useEffect(() => {
    const unsubscribe = memberService.subscribe(
      (list) => {
        const activeMembers = list.filter((member) => member.status !== "inactive");
        setMembers(activeMembers);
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
      weekDates[0],
      weekDates[6],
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
  }, [weekDates]);

  useEffect(() => {
    const today = new Date();
    const start = new Date(today);
    start.setMonth(start.getMonth() - 3);

    const startDate = start.toISOString().split("T")[0];
    const endDate = today.toISOString().split("T")[0];

    const unsubscribe = subscribeToAttendanceWindow(
      startDate,
      endDate,
      ({ records }) => {
        setHistoryRecords(records);
      },
      (error) => {
        console.error("Error loading attendance history:", error);
      }
    );

    return () => unsubscribe();
  }, []);

  const goToPreviousWeek = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() - 7);
    setSelectedDate(d.toISOString().split("T")[0]);
  };

  const goToNextWeek = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 7);
    setSelectedDate(d.toISOString().split("T")[0]);
  };

  const getMembersAbsentFor = (period) => {
    if (period === "all") return members;

    const cutoff = new Date();

    if (period === "2weeks") cutoff.setDate(cutoff.getDate() - 14);
    else if (period === "1month") cutoff.setMonth(cutoff.getMonth() - 1);
    else if (period === "3months") cutoff.setMonth(cutoff.getMonth() - 3);

    return members.filter((member) => {
      const lastPresentDate = historyRecords
        .filter((record) =>
          Array.isArray(record.presentMemberIds) &&
          record.presentMemberIds.includes(member.id)
        )
        .map((record) => record.date)
        .sort()
        .pop();

      return !lastPresentDate || new Date(lastPresentDate) < cutoff;
    });
  };

  const displayedMembers =
    absenceFilter === "all" ? members : getMembersAbsentFor(absenceFilter);

  const filters = [
    { id: "all", label: "All Members" },
    { id: "2weeks", label: "Absent 2+ Weeks" },
    { id: "1month", label: "Absent 1+ Month" },
    { id: "3months", label: "Absent 3+ Months" },
  ];

  const loading = loadingMembers || loadingAttendance;

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading attendance records...
      </div>
    );
  }

  const weekStart = new Date(weekDates[0]);
  const weekEnd = new Date(weekDates[6]);
  const weekLabel = `${weekStart.toLocaleDateString("en-US", {
    month: "short",
  })} ${weekStart.getDate()} – ${weekEnd.toLocaleDateString("en-US", {
    month: "short",
  })} ${weekEnd.getDate()}, ${weekEnd.getFullYear()}`;

  return (
    <div className="space-y-8 p-1">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Weekly Attendance</h2>
          <p className="text-muted-foreground mt-1">{weekLabel}</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            Live reflection of attendance already closed from the attendance page
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start lg:self-auto">
          <button
            onClick={goToPreviousWeek}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
          >
            <ChevronLeft size={15} /> Prev
          </button>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-4 py-2.5 border border-border rounded-lg text-sm text-foreground bg-card hover:border-primary transition-colors"
          />

          <button
            onClick={goToNextWeek}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
          >
            Next <ChevronRight size={15} />
          </button>

          <button
            onClick={() =>
              exportAttendanceToCSV(
                displayedMembers,
                weekPresence,
                weekDates
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-sm"
          >
            <Download size={15} /> Export CSV
          </button>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-foreground mb-3">
          Filter by Absence
        </h3>
        <div className="flex gap-2 flex-wrap">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setAbsenceFilter(f.id)}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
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

      <div className="rounded-xl border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-primary text-primary-foreground">
                <th className="text-left px-6 py-4 font-semibold text-sm sticky left-0 z-10 bg-primary w-48">
                  Member Name
                </th>

                {DAYS.map((dayName, idx) => (
                  <th
                    key={weekDates[idx]}
                    className="text-center px-4 py-4 font-semibold text-sm min-w-[7rem]"
                  >
                    <div className="text-xs uppercase tracking-wider font-medium opacity-80">
                      {dayName}
                    </div>
                    <div className="text-base font-bold mt-0.5">
                      {new Date(weekDates[idx]).getDate()}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-border">
              {displayedMembers.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-6 py-16 text-center text-muted-foreground text-sm"
                  >
                    {members.length === 0
                      ? "No active members found. Add members from the Members tab."
                      : "No members match the selected absence filter."}
                  </td>
                </tr>
              ) : (
                displayedMembers.map((member, idx) => (
                  <tr
                    key={member.id}
                    className={`transition-colors hover:bg-muted/40 ${
                      idx % 2 !== 0 ? "bg-muted/20" : ""
                    }`}
                  >
                    <td className="px-6 py-4 font-medium text-foreground text-sm sticky left-0 z-10 bg-inherit w-48">
                      {member.fullName}
                    </td>

                    {weekDates.map((dateStr) => {
                      const dayRecord = weekPresence[dateStr];
                      const hasAttendanceRecord = !!dayRecord?.hasRecord;
                      const isPresent = dayRecord?.members?.[member.id] === true;
                      const isAbsent =
                        hasAttendanceRecord && dayRecord?.members?.[member.id] === false;

                      return (
                        <td key={dateStr} className="text-center px-4 py-3">
                          <div className="mx-auto flex items-center justify-center">
                            {isPresent ? (
                              <CheckCircle
                                size={28}
                                strokeWidth={1.8}
                                className="text-emerald-500"
                              />
                            ) : isAbsent ? (
                              <XCircle
                                size={28}
                                strokeWidth={1.8}
                                className="text-rose-400"
                              />
                            ) : (
                              <MinusCircle
                                size={28}
                                strokeWidth={1.8}
                                className="text-gray-300"
                              />
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center gap-6 flex-wrap">
        <div className="flex items-center gap-2.5">
          <CheckCircle size={22} strokeWidth={1.8} className="text-emerald-500" />
          <div>
            <p className="text-sm font-semibold text-foreground">Present</p>
            <p className="text-xs text-muted-foreground">
              Member was marked present
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <XCircle size={22} strokeWidth={1.8} className="text-rose-400" />
          <div>
            <p className="text-sm font-semibold text-foreground">Absent</p>
            <p className="text-xs text-muted-foreground">
              Attendance was closed and member was not present
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <MinusCircle size={22} strokeWidth={1.8} className="text-gray-300" />
          <div>
            <p className="text-sm font-semibold text-foreground">No Record</p>
            <p className="text-xs text-muted-foreground">
              No attendance record saved for that day
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
