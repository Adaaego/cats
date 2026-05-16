import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase";

const SCHEDULE_STATUS_OPTIONS = [
  { value: "not-set", label: "Not Set" },
  { value: "scheduled", label: "Scheduled" },
  { value: "not-scheduled", label: "Not Scheduled" },
];

const ATTENDANCE_STATUS_OPTIONS = [
  { value: "not-marked", label: "Not Marked" },
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
];

const formatDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDateKey = (dateKey) => {
  if (!dateKey) return null;
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
};

const getSaturdaysInMonth = (date) => {
  const year = date.getFullYear();
  const month = date.getMonth();
  const saturdays = [];

  for (let day = 1; day <= 31; day += 1) {
    const current = new Date(year, month, day);
    if (current.getMonth() !== month) break;
    if (current.getDay() === 6) {
      saturdays.push(current);
    }
  }

  return saturdays;
};

const formatSaturdayHeader = (date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

const normalizeYouthMember = (docSnap) => {
  const data = docSnap.data();

  return {
    id: docSnap.id,
    memberId: data?.memberId || docSnap.id,
    name: data?.fullName || data?.name || "Unnamed Member",
    phone: data?.phone || data?.phoneNumber || "",
    totalScheduled: Number(data?.totalScheduled ?? data?.totalSchedules ?? 0) || 0,
    totalPresent: Number(data?.totalPresent ?? 0) || 0,
  };
};

const normalizeSchedule = (docSnap) => {
  const data = docSnap.data();

  return {
    id: docSnap.id,
    date: data?.date || docSnap.id,
    members: data?.members || {},
    attendance: data?.attendance || {},
  };
};

const getCellStatus = (schedules, memberId, saturdayDate) => {
  const schedule = schedules.get(saturdayDate);
  return schedule?.members?.[memberId] || "not-set";
};

const getCellColor = (status) => {
  switch (status) {
    case "scheduled":
      return "bg-emerald-100 text-emerald-900";
    case "not-scheduled":
      return "bg-red-100 text-red-900";
    default:
      return "bg-gray-100 text-gray-500";
  }
};

const getCellText = (status) => {
  switch (status) {
    case "scheduled":
      return "Scheduled";
    case "not-scheduled":
      return "Not Scheduled";
    default:
      return "Not Set";
  }
};

const getScheduledMemberIds = (schedule) => {
  if (!schedule?.members) return [];

  return Object.entries(schedule.members)
    .filter(([, status]) => status === "scheduled")
    .map(([memberId]) => memberId);
};

const buildPrintHtml = ({ title, subtitle, dates, youthMembers, schedules }) => {
  let html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>${title}</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          padding: 20px;
          background-color: white;
        }
        .container {
          max-width: 1200px;
          margin: 0 auto;
        }
        h1 {
          text-align: center;
          color: #1e293b;
          margin-bottom: 8px;
          font-size: 24px;
        }
        .subtitle {
          text-align: center;
          color: #64748b;
          margin-bottom: 24px;
          font-size: 14px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 20px;
        }
        th, td {
          border: 1px solid #cbd5e1;
          padding: 12px;
          text-align: center;
          font-size: 12px;
        }
        th {
          background-color: #1e293b;
          color: white;
          font-weight: bold;
        }
        td {
          height: 40px;
        }
        .member-name {
          text-align: left;
          background-color: #f8fafc;
          font-weight: 600;
        }
        .scheduled {
          background-color: #dcfce7;
          color: #166534;
          font-weight: 600;
        }
        .not-scheduled {
          background-color: #fee2e2;
          color: #991b1b;
          font-weight: 600;
        }
        .not-set {
          background-color: #f3f4f6;
          color: #9ca3af;
        }
        .footer {
          margin-top: 30px;
          text-align: center;
          font-size: 10px;
          color: #64748b;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <h1>${title}</h1>
        <p class="subtitle">${subtitle}</p>
        <table>
          <thead>
            <tr>
              <th style="text-align:left;">Member Name</th>
  `;

  dates.forEach((date) => {
    html += `<th>${formatSaturdayHeader(date)}</th>`;
  });

  html += `
            </tr>
          </thead>
          <tbody>
  `;

  youthMembers.forEach((member) => {
    html += `<tr><td class="member-name">${member.name}</td>`;

    dates.forEach((date) => {
      const dateKey = formatDateKey(date);
      const status = getCellStatus(schedules, member.id, dateKey);
      html += `<td class="${status}">${getCellText(status)}</td>`;
    });

    html += `</tr>`;
  });

  html += `
          </tbody>
        </table>
        <div class="footer">
          <p>Generated on ${new Date().toLocaleDateString("en-US", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
          })}</p>
        </div>
      </div>
    </body>
    </html>
  `;

  return html;
};

const SetScheduleModal = ({
  open,
  onClose,
  youthMembers,
  saturdays,
  selectedDate,
  setSelectedDate,
  modalStatuses,
  setModalStatuses,
  onSave,
  isSaving,
}) => {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-start justify-center px-4 pt-24 pointer-events-none">
      <div className="bg-card rounded-lg p-6 max-w-3xl w-full shadow-xl border border-border max-h-[90vh] overflow-hidden flex flex-col pointer-events-auto">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-bold text-foreground">Set Schedule</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Select a Saturday and update member schedules
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold transition-colors"
            disabled={isSaving}
          >
            Close
          </button>
        </div>

        <div className="mb-4">
          <label className="block text-sm font-semibold text-foreground mb-2">
            Saturday Date
          </label>
          <select
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full h-11 px-4 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {saturdays.map((date) => {
              const dateKey = formatDateKey(date);
              return (
                <option key={dateKey} value={dateKey}>
                  {date.toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </option>
              );
            })}
          </select>
        </div>

        <div className="border border-border rounded-lg overflow-hidden flex-1 overflow-y-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-muted border-b border-border">
                <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">
                  Member Name
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">
                  Phone
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {youthMembers.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                    No youth members added yet
                  </td>
                </tr>
              ) : (
                youthMembers.map((member) => (
                  <tr key={member.id} className="border-b border-border hover:bg-muted/30">
                    <td className="px-4 py-3 text-sm font-medium text-foreground">
                      {member.name}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {member.phone || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={modalStatuses[member.id] || "not-set"}
                        onChange={(e) =>
                          setModalStatuses((prev) => ({
                            ...prev,
                            [member.id]: e.target.value,
                          }))
                        }
                        className="w-full h-10 px-3 border border-border rounded-lg bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {SCHEDULE_STATUS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="pt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving || !selectedDate}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold transition-colors disabled:opacity-50"
          >
            {isSaving ? "Updating..." : "Update Schedule"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

const MarkAttendanceModal = ({
  open,
  onClose,
  availableDates,
  selectedDate,
  setSelectedDate,
  scheduledMembers,
  modalAttendanceStatuses,
  setModalAttendanceStatuses,
  onSave,
  isSaving,
}) => {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-start justify-center px-4 pt-24 pointer-events-none">
      <div className="bg-card rounded-lg p-6 max-w-3xl w-full shadow-xl border border-border max-h-[90vh] overflow-hidden flex flex-col pointer-events-auto">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-bold text-foreground">Mark Attendance</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Select a scheduled Saturday and mark who was present
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold transition-colors"
            disabled={isSaving}
          >
            Close
          </button>
        </div>

        <div className="mb-4">
          <label className="block text-sm font-semibold text-foreground mb-2">
            Scheduled Saturday
          </label>
          <select
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full h-11 px-4 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {availableDates.map((date) => {
              const dateKey = formatDateKey(date);
              return (
                <option key={dateKey} value={dateKey}>
                  {date.toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </option>
              );
            })}
          </select>
        </div>

        <div className="border border-border rounded-lg overflow-hidden flex-1 overflow-y-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-muted border-b border-border">
                <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">
                  Member Name
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">
                  Phone
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold text-foreground">
                  Attendance
                </th>
              </tr>
            </thead>
            <tbody>
              {scheduledMembers.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                    No scheduled members for this date
                  </td>
                </tr>
              ) : (
                scheduledMembers.map((member) => (
                  <tr key={member.id} className="border-b border-border hover:bg-muted/30">
                    <td className="px-4 py-3 text-sm font-medium text-foreground">
                      {member.name}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {member.phone || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={modalAttendanceStatuses[member.id] || "not-marked"}
                        onChange={(e) =>
                          setModalAttendanceStatuses((prev) => ({
                            ...prev,
                            [member.id]: e.target.value,
                          }))
                        }
                        className="w-full h-10 px-3 border border-border rounded-lg bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {ATTENDANCE_STATUS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="pt-4 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving || !selectedDate}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition-colors disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Save Attendance"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

const YouthRosterPage = () => {
  const [youthMembers, setYouthMembers] = useState([]);
  const [schedules, setSchedules] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const [showSetScheduleModal, setShowSetScheduleModal] = useState(false);
  const [selectedScheduleDate, setSelectedScheduleDate] = useState("");
  const [modalStatuses, setModalStatuses] = useState({});
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [selectedAttendanceDate, setSelectedAttendanceDate] = useState("");
  const [modalAttendanceStatuses, setModalAttendanceStatuses] = useState({});
  const [isSavingAttendance, setIsSavingAttendance] = useState(false);

  const [printScope, setPrintScope] = useState("month");
  const [selectedPrintWeek, setSelectedPrintWeek] = useState("");

  useEffect(() => {
    const unsubscribeMembers = onSnapshot(
      collection(db, "youth-members"),
      (snapshot) => {
        const membersData = snapshot.docs
          .map(normalizeYouthMember)
          .sort((a, b) => a.name.localeCompare(b.name));

        setYouthMembers(membersData);
        setLoading(false);
      },
      (error) => {
        console.error("Error loading youth members:", error);
        setLoading(false);
      }
    );

    const unsubscribeSchedules = onSnapshot(
      collection(db, "youth-rosters"),
      (snapshot) => {
        const nextSchedules = new Map();

        snapshot.docs.forEach((docSnap) => {
          const schedule = normalizeSchedule(docSnap);
          nextSchedules.set(schedule.date, schedule);
        });

        setSchedules(nextSchedules);
      },
      (error) => {
        console.error("Error loading youth schedules:", error);
      }
    );

    return () => {
      unsubscribeMembers();
      unsubscribeSchedules();
    };
  }, []);

  const saturdays = useMemo(
    () => getSaturdaysInMonth(currentMonth),
    [currentMonth]
  );

  const monthName = currentMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const setScheduleDates = useMemo(() => {
    return saturdays.filter((date) => {
      const schedule = schedules.get(formatDateKey(date));
      return getScheduledMemberIds(schedule).length > 0;
    });
  }, [saturdays, schedules]);

  const scheduledMembersForAttendance = useMemo(() => {
    const schedule = schedules.get(selectedAttendanceDate);
    const scheduledIds = new Set(getScheduledMemberIds(schedule));

    return youthMembers.filter((member) => scheduledIds.has(member.id));
  }, [schedules, selectedAttendanceDate, youthMembers]);

  useEffect(() => {
    if (saturdays.length === 0) {
      setSelectedScheduleDate("");
      setSelectedPrintWeek("");
      return;
    }

    const firstSaturdayKey = formatDateKey(saturdays[0]);

    setSelectedScheduleDate((prev) =>
      prev && saturdays.some((date) => formatDateKey(date) === prev)
        ? prev
        : firstSaturdayKey
    );

    setSelectedPrintWeek((prev) =>
      prev && saturdays.some((date) => formatDateKey(date) === prev)
        ? prev
        : firstSaturdayKey
    );
  }, [saturdays]);

  useEffect(() => {
    if (setScheduleDates.length === 0) {
      setSelectedAttendanceDate("");
      return;
    }

    const firstScheduledDate = formatDateKey(setScheduleDates[0]);

    setSelectedAttendanceDate((prev) =>
      prev && setScheduleDates.some((date) => formatDateKey(date) === prev)
        ? prev
        : firstScheduledDate
    );
  }, [setScheduleDates]);

  useEffect(() => {
    if (!showSetScheduleModal || !selectedScheduleDate) return;

    const existingSchedule = schedules.get(selectedScheduleDate);
    const nextStatuses = {};

    youthMembers.forEach((member) => {
      nextStatuses[member.id] =
        existingSchedule?.members?.[member.id] || "not-set";
    });

    setModalStatuses(nextStatuses);
  }, [showSetScheduleModal, selectedScheduleDate, schedules, youthMembers]);

  useEffect(() => {
    if (!showAttendanceModal || !selectedAttendanceDate) return;

    const existingSchedule = schedules.get(selectedAttendanceDate);
    const nextStatuses = {};

    scheduledMembersForAttendance.forEach((member) => {
      nextStatuses[member.id] =
        existingSchedule?.attendance?.[member.id] || "not-marked";
    });

    setModalAttendanceStatuses(nextStatuses);
  }, [
    showAttendanceModal,
    selectedAttendanceDate,
    schedules,
    scheduledMembersForAttendance,
  ]);

  const closeSetScheduleModal = () => {
    if (isSavingSchedule) return;
    setShowSetScheduleModal(false);
    setModalStatuses({});
  };

  const closeAttendanceModal = () => {
    if (isSavingAttendance) return;
    setShowAttendanceModal(false);
    setModalAttendanceStatuses({});
  };

  const handleSaveSchedule = async () => {
    if (!selectedScheduleDate) return;

    try {
      setIsSavingSchedule(true);

      const rosterRef = doc(db, "youth-rosters", selectedScheduleDate);

      await runTransaction(db, async (transaction) => {
        const rosterSnap = await transaction.get(rosterRef);
        const existingData = rosterSnap.exists() ? rosterSnap.data() : {};
        const existingMembers = existingData?.members || {};
        const existingAttendance = existingData?.attendance || {};

        const nextMembers = Object.entries(modalStatuses).reduce((acc, [memberId, status]) => {
          if (status !== "not-set") {
            acc[memberId] = status;
          }
          return acc;
        }, {});

        const nextAttendance = Object.entries(existingAttendance).reduce(
          (acc, [memberId, status]) => {
            if (nextMembers[memberId] === "scheduled") {
              acc[memberId] = status;
            }
            return acc;
          },
          {}
        );

        const affectedMemberIds = new Set([
          ...Object.keys(existingMembers),
          ...Object.keys(nextMembers),
          ...Object.keys(existingAttendance),
        ]);

        for (const memberId of affectedMemberIds) {
          const oldScheduled = existingMembers[memberId] === "scheduled";
          const newScheduled = nextMembers[memberId] === "scheduled";
          const oldPresent = existingAttendance[memberId] === "present";
          const newPresent = nextAttendance[memberId] === "present";

          const scheduledDelta =
            (newScheduled ? 1 : 0) - (oldScheduled ? 1 : 0);
          const presentDelta =
            (newPresent ? 1 : 0) - (oldPresent ? 1 : 0);

          if (scheduledDelta !== 0 || presentDelta !== 0) {
            const memberRef = doc(db, "youth-members", memberId);
            const memberSnap = await transaction.get(memberRef);

            if (memberSnap.exists()) {
              const memberData = memberSnap.data();
              const currentTotalScheduled =
                Number(memberData?.totalScheduled ?? memberData?.totalSchedules ?? 0) || 0;
              const currentTotalPresent =
                Number(memberData?.totalPresent ?? 0) || 0;

              transaction.update(memberRef, {
                totalScheduled: Math.max(0, currentTotalScheduled + scheduledDelta),
                totalPresent: Math.max(0, currentTotalPresent + presentDelta),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        if (
          Object.keys(nextMembers).length === 0 &&
          Object.keys(nextAttendance).length === 0
        ) {
          transaction.delete(rosterRef);
        } else {
          transaction.set(rosterRef, {
            date: selectedScheduleDate,
            members: nextMembers,
            attendance: nextAttendance,
            updatedAt: serverTimestamp(),
          });
        }
      });

      setShowSetScheduleModal(false);
      setModalStatuses({});
    } catch (error) {
      console.error("Error saving youth schedule:", error);
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleSaveAttendance = async () => {
    if (!selectedAttendanceDate) return;

    try {
      setIsSavingAttendance(true);

      const rosterRef = doc(db, "youth-rosters", selectedAttendanceDate);

      await runTransaction(db, async (transaction) => {
        const rosterSnap = await transaction.get(rosterRef);

        if (!rosterSnap.exists()) {
          throw new Error("Roster does not exist for the selected date");
        }

        const existingData = rosterSnap.data();
        const existingMembers = existingData?.members || {};
        const existingAttendance = existingData?.attendance || {};
        const scheduledMemberIds = getScheduledMemberIds({
          members: existingMembers,
        });

        const nextAttendance = scheduledMemberIds.reduce((acc, memberId) => {
          const nextStatus = modalAttendanceStatuses[memberId] || "not-marked";
          if (nextStatus !== "not-marked") {
            acc[memberId] = nextStatus;
          }
          return acc;
        }, {});

        for (const memberId of scheduledMemberIds) {
          const oldPresent = existingAttendance[memberId] === "present";
          const newPresent = nextAttendance[memberId] === "present";
          const presentDelta =
            (newPresent ? 1 : 0) - (oldPresent ? 1 : 0);

          if (presentDelta !== 0) {
            const memberRef = doc(db, "youth-members", memberId);
            const memberSnap = await transaction.get(memberRef);

            if (memberSnap.exists()) {
              const memberData = memberSnap.data();
              const currentTotalPresent =
                Number(memberData?.totalPresent ?? 0) || 0;

              transaction.update(memberRef, {
                totalPresent: Math.max(0, currentTotalPresent + presentDelta),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        transaction.set(rosterRef, {
          date: selectedAttendanceDate,
          members: existingMembers,
          attendance: nextAttendance,
          updatedAt: serverTimestamp(),
        });
      });

      setShowAttendanceModal(false);
      setModalAttendanceStatuses({});
    } catch (error) {
      console.error("Error saving attendance:", error);
    } finally {
      setIsSavingAttendance(false);
    }
  };

  const navigateMonth = (direction) => {
    setCurrentMonth((prev) => {
      const next = new Date(prev);
      next.setMonth(prev.getMonth() + direction);
      return new Date(next.getFullYear(), next.getMonth(), 1);
    });
  };

  const handlePrint = () => {
    let datesToPrint = [];
    let title = "Youth Church Cleaning Schedule";
    let subtitle = monthName;

    if (printScope === "week") {
      const selectedDate = parseDateKey(selectedPrintWeek);
      if (!selectedDate) return;
      datesToPrint = [selectedDate];
      title = "Youth Church Weekly Cleaning Schedule";
      subtitle = selectedDate.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    }

    if (printScope === "month") {
      datesToPrint = saturdays;
      title = "Youth Church Monthly Cleaning Schedule";
      subtitle = monthName;
    }

    if (printScope === "set-only") {
      datesToPrint = saturdays.filter((date) => {
        const dateKey = formatDateKey(date);
        const schedule = schedules.get(dateKey);
        return getScheduledMemberIds(schedule).length > 0;
      });

      if (datesToPrint.length === 0) {
        window.alert("There are no schedules set for this month.");
        return;
      }

      title = "Youth Church Set Schedules";
      subtitle = `${monthName} — Only scheduled dates`;
    }

    const html = buildPrintHtml({
      title,
      subtitle,
      dates: datesToPrint,
      youthMembers,
      schedules,
    });

    const printWindow = window.open("", "", "width=1200,height=800");
    printWindow?.document.write(html);
    printWindow?.document.close();
    printWindow?.print();
  };

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground">Loading...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-start gap-4">
        <div>
          <h2 className="text-2xl font-bold text-foreground">
            {monthName} Cleaning Schedule
          </h2>
          <p className="text-muted-foreground mt-1">
            Set schedules and mark attendance for scheduled Saturdays
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => setShowSetScheduleModal(true)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm transition-colors"
          >
            Set Schedule
          </button>

          <button
            onClick={() => setShowAttendanceModal(true)}
            disabled={setScheduleDates.length === 0}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-sm transition-colors disabled:opacity-50"
          >
            Mark Attendance
          </button>

          <div className="flex gap-2">
            <select
              value={printScope}
              onChange={(e) => setPrintScope(e.target.value)}
              className="px-3 py-2 border border-border rounded-lg bg-background text-foreground text-sm"
            >
              <option value="week">Print Week</option>
              <option value="month">Print Month</option>
              <option value="set-only">Print Set Schedules</option>
            </select>

            {printScope === "week" && (
              <select
                value={selectedPrintWeek}
                onChange={(e) => setSelectedPrintWeek(e.target.value)}
                className="px-3 py-2 border border-border rounded-lg bg-background text-foreground text-sm"
              >
                {saturdays.map((date) => {
                  const dateKey = formatDateKey(date);
                  return (
                    <option key={dateKey} value={dateKey}>
                      {date.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </option>
                  );
                })}
              </select>
            )}

            <button
              onClick={handlePrint}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold text-sm transition-colors"
            >
              Print
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={() => navigateMonth(-1)}
          className="px-3 py-2 border border-border rounded-lg bg-background text-foreground hover:bg-muted transition-colors text-sm font-semibold"
        >
          Prev
        </button>
        <button
          onClick={() => navigateMonth(1)}
          className="px-3 py-2 border border-border rounded-lg bg-background text-foreground hover:bg-muted transition-colors text-sm font-semibold"
        >
          Next
        </button>
      </div>

      <div className="bg-white border border-border rounded-lg overflow-hidden shadow">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="text-left px-6 py-4 font-semibold w-40">Member Name</th>
                {saturdays.map((saturday) => {
                  const dateStr = formatDateKey(saturday);
                  return (
                    <th
                      key={dateStr}
                      className="px-4 py-4 font-semibold text-center whitespace-nowrap text-sm min-w-32"
                    >
                      {formatSaturdayHeader(saturday)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {youthMembers.length === 0 ? (
                <tr>
                  <td
                    colSpan={saturdays.length + 1}
                    className="px-6 py-8 text-center text-muted-foreground"
                  >
                    No youth members added yet
                  </td>
                </tr>
              ) : (
                youthMembers.map((member, idx) => (
                  <tr key={member.id} className={idx % 2 === 0 ? "bg-white" : "bg-gray-50"}>
                    <td className="px-6 py-4 font-semibold text-foreground">
                      {member.name}
                    </td>
                    {saturdays.map((saturday) => {
                      const dateStr = formatDateKey(saturday);
                      const status = getCellStatus(schedules, member.id, dateStr);

                      return (
                        <td
                          key={`${member.id}-${dateStr}`}
                          className={`px-4 py-4 text-center font-semibold text-sm transition-colors ${getCellColor(status)}`}
                        >
                          {getCellText(status)}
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

      <div className="flex gap-6 text-sm flex-wrap">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-emerald-100 border border-emerald-200 rounded"></div>
          <span className="text-foreground font-medium">Scheduled</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-red-100 border border-red-200 rounded"></div>
          <span className="text-foreground font-medium">Not Scheduled</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-gray-100 border border-gray-200 rounded"></div>
          <span className="text-muted-foreground font-medium">Not Set</span>
        </div>
      </div>

      <SetScheduleModal
        open={showSetScheduleModal}
        onClose={closeSetScheduleModal}
        youthMembers={youthMembers}
        saturdays={saturdays}
        selectedDate={selectedScheduleDate}
        setSelectedDate={setSelectedScheduleDate}
        modalStatuses={modalStatuses}
        setModalStatuses={setModalStatuses}
        onSave={handleSaveSchedule}
        isSaving={isSavingSchedule}
      />

      <MarkAttendanceModal
        open={showAttendanceModal}
        onClose={closeAttendanceModal}
        availableDates={setScheduleDates}
        selectedDate={selectedAttendanceDate}
        setSelectedDate={setSelectedAttendanceDate}
        scheduledMembers={scheduledMembersForAttendance}
        modalAttendanceStatuses={modalAttendanceStatuses}
        setModalAttendanceStatuses={setModalAttendanceStatuses}
        onSave={handleSaveAttendance}
        isSaving={isSavingAttendance}
      />
    </div>
  );
};

export default YouthRosterPage;