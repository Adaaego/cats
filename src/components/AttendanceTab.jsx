import { useEffect, useState } from "react";
import {
  members as memberService,
  attendance as attendanceService,
} from "../Lib/data-service";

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
  const [members, setMembers] = useState([]);
  const [weekDates, setWeekDates] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [loading, setLoading] = useState(true);
  const [absenceFilter, setAbsenceFilter] = useState("all");

  const getWeekDates = (dateStr) => {
    const date = new Date(dateStr);
    const day = date.getDay();
    const diff = date.getDate() - day;
    const sunday = new Date(date.setDate(diff));

    const dates = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(sunday);
      d.setDate(d.getDate() + i);
      dates.push(d.toISOString().split("T")[0]);
    }
    return dates;
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        const dates = getWeekDates(selectedDate);
        setWeekDates(dates);

        const membersList = await memberService.getAll();
        const sorted = membersList.sort((a, b) =>
          a.fullName.localeCompare(b.fullName)
        );
        setMembers(sorted);

        const attendanceMap = {};
        for (const dateStr of dates) {
          const dayData = await attendanceService.getByDate(dateStr);
          attendanceMap[dateStr] = dayData || {};
        }
        setAttendance(attendanceMap);
      } catch (error) {
        console.error("Error loading data:", error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [selectedDate]);

  const handleToggleAttendance = async (memberId, dateStr, currentValue) => {
    try {
      await attendanceService.markPresent(dateStr, memberId, !currentValue);
      setAttendance((prev) => ({
        ...prev,
        [dateStr]: {
          ...prev[dateStr],
          [memberId]: !currentValue,
        },
      }));
    } catch (error) {
      console.error("Error updating attendance:", error);
    }
  };

  const goToPreviousWeek = () => {
    const prev = new Date(selectedDate);
    prev.setDate(prev.getDate() - 7);
    setSelectedDate(prev.toISOString().split("T")[0]);
  };

  const goToNextWeek = () => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + 7);
    setSelectedDate(next.toISOString().split("T")[0]);
  };

  const formatDateHeader = (dateStr) => {
    const date = new Date(dateStr);
    return date.getDate();
  };

  const getMembersAbsentFor = (period) => {
    const cutoffDate = new Date();

    switch (period) {
      case "2weeks":
        cutoffDate.setDate(cutoffDate.getDate() - 14);
        break;
      case "1month":
        cutoffDate.setMonth(cutoffDate.getMonth() - 1);
        break;
      case "3months":
        cutoffDate.setMonth(cutoffDate.getMonth() - 3);
        break;
      default:
        return members;
    }

    return members.filter((member) => {
      let lastPresentDate = null;
      const allDates = Object.keys(attendance).sort().reverse();

      for (const dateStr of allDates) {
        const isPresent = attendance[dateStr]?.[member.id];
        if (isPresent) {
          lastPresentDate = new Date(dateStr);
          break;
        }
      }

      if (!lastPresentDate) {
        return true;
      }

      return lastPresentDate < cutoffDate;
    });
  };

  const displayedMembers =
    absenceFilter === "all" ? members : getMembersAbsentFor(absenceFilter);

  if (loading) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        Loading attendance records...
      </div>
    );
  }

  const weekStart = new Date(weekDates[0]);
  const weekEnd = new Date(weekDates[6]);
  const monthStart = weekStart.toLocaleDateString("en-US", { month: "short" });
  const dayStart = weekStart.getDate();
  const monthEnd = weekEnd.toLocaleDateString("en-US", { month: "short" });
  const dayEnd = weekEnd.getDate();
  const year = weekEnd.getFullYear();

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">
            Weekly Attendance
          </h2>
          <p className="text-muted-foreground mt-2">
            {monthStart} {dayStart} - {monthEnd} {dayEnd}, {year}
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            Track member attendance by day
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={goToPreviousWeek}
            className="px-4 py-2 text-sm font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
          >
            Previous Week
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-4 py-2 border border-border rounded-lg text-sm text-foreground bg-card hover:border-primary transition-colors"
          />
          <button
            onClick={goToNextWeek}
            className="px-4 py-2 text-sm font-medium text-foreground bg-card border border-border rounded-lg hover:bg-muted transition-colors"
          >
            Next Week
          </button>
          <button
            onClick={() => exportAttendanceToCSV(members, attendance, weekDates)}
            className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
          >
            Export CSV
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground mb-3">
            Filter by Absence
          </h3>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => setAbsenceFilter("all")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                absenceFilter === "all"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-muted/80"
              }`}
            >
              All Members
            </button>
            <button
              onClick={() => setAbsenceFilter("2weeks")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                absenceFilter === "2weeks"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-muted/80"
              }`}
            >
              Absent 2+ Weeks
            </button>
            <button
              onClick={() => setAbsenceFilter("1month")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                absenceFilter === "1month"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-muted/80"
              }`}
            >
              Absent 1+ Month
            </button>
            <button
              onClick={() => setAbsenceFilter("3months")}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                absenceFilter === "3months"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-muted/80"
              }`}
            >
              Absent 3+ Months
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-primary text-primary-foreground border-b border-primary">
                <th className="text-left px-6 py-4 font-semibold text-sm sticky left-0 z-10 bg-primary w-48">
                  Member Name
                </th>
                {DAYS.map((dayName, idx) => (
                  <th
                    key={weekDates[idx]}
                    className="text-center px-4 py-4 font-semibold text-sm min-w-28"
                  >
                    <div className="text-xs uppercase tracking-wider font-medium opacity-90">
                      {dayName}
                    </div>
                    <div className="text-sm font-bold mt-1">
                      {formatDateHeader(weekDates[idx])}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayedMembers.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-6 py-16 text-center text-muted-foreground text-sm"
                  >
                    {members.length === 0
                      ? "No members added yet. Add members from the Members tab to start tracking attendance."
                      : "No members match the selected absence filter."}
                  </td>
                </tr>
              ) : (
                displayedMembers.map((member) => (
                  <tr
                    key={member.id}
                    className="border-b border-border hover:bg-muted/20 transition-colors"
                  >
                    <td className="px-6 py-4 font-medium text-foreground bg-muted/10 sticky left-0 z-10 w-48">
                      {member.fullName}
                    </td>
                    {weekDates.map((dateStr) => {
                      const isPresent = attendance[dateStr]?.[member.id] ?? false;
                      return (
                        <td key={dateStr} className="text-center px-4 py-4">
                          <button
                            onClick={() =>
                              handleToggleAttendance(
                                member.id,
                                dateStr,
                                isPresent
                              )
                            }
                            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all border-2 ${
                              isPresent
                                ? "border-emerald-500 bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                                : "border-gray-300 bg-gray-50 text-gray-400 hover:bg-gray-100"
                            }`}
                            title={isPresent ? "Mark absent" : "Mark present"}
                          >
                            {isPresent ? (
                              <svg
                                className="w-5 h-5"
                                fill="currentColor"
                                viewBox="0 0 20 20"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                  clipRule="evenodd"
                                />
                              </svg>
                            ) : (
                              <svg
                                className="w-5 h-5"
                                fill="currentColor"
                                viewBox="0 0 20 20"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                                  clipRule="evenodd"
                                />
                              </svg>
                            )}
                          </button>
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="flex items-center gap-4 p-5 bg-card rounded-lg border border-border">
          <div className="w-10 h-10 bg-emerald-500 text-white rounded-lg flex items-center justify-center font-bold text-sm">
            P
          </div>
          <div>
            <div className="font-semibold text-foreground text-sm">Present</div>
            <div className="text-xs text-muted-foreground">
              Member marked present
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4 p-5 bg-card rounded-lg border border-border">
          <div className="w-10 h-10 bg-gray-200 text-gray-400 rounded-lg flex items-center justify-center font-bold text-sm">
            —
          </div>
          <div>
            <div className="font-semibold text-foreground text-sm">Absent</div>
            <div className="text-xs text-muted-foreground">
              Not marked present
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}