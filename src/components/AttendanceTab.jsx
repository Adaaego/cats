import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { todayDate, addDays, reportingWeek, reportingMonthForDate, reportingMonth, throughToday, formatReportingRange } from "../Lib/reportingPeriods";
import { exportFilename } from "../Lib/exportNaming";
import AttendanceSessions from "./AttendanceSessions";
import { useOrganization } from "../firebase/organizationContext";
import { useEffect, useMemo, useState } from "react";

import {
  Search,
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

/*
 * Attendance is recorded by Sunday using YYYY-MM-DD values.
 *
 * Parsing a plain "yyyy-mm-dd" string directly can be interpreted as UTC
 * by JavaScript. In some time zones this can shift the date backwards by
 * one day when read in local time.
 *
 * Appending T00:00:00 keeps the value anchored to local midnight and
 * prevents the attendance date from unexpectedly changing.
 */
const pad = (number) =>
  String(number).padStart(2, "0");

const toDateStr = (date) =>
  `${date.getFullYear()}-${pad(
    date.getMonth() + 1
  )}-${pad(date.getDate())}`;

const parseDateStr = (dateStr) =>
  new Date(`${dateStr}T00:00:00`);

function LegacyAttendanceTab({ allServices = false, compact = false, reportingPeriods }) {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const [members, setMembers] = useState(
    () =>
      memberService.getCached?.() || []
  );

  const [
    weekPresence,
    setWeekPresence,
  ] = useState({});

  const [
    historyRecords,
    setHistoryRecords,
  ] = useState([]);

  const today = todayDate();
  const [anchorDate,setAnchorDate] = useState(()=>addDays(today,-parseDateStr(today).getDay()));
  const [periodType,setPeriodType] = useState("four-weeks");
  const [membersError,setMembersError] = useState("");
  const [attendanceError,setAttendanceError] = useState("");
  const [loadedRange,setLoadedRange] = useState("");
  const [
    loadingMembers,
    setLoadingMembers,
  ] = useState(
    () =>
      !(
        memberService.hasLoaded?.() ??
        false
      )
  );

  const [
    loadingAttendance,
    setLoadingAttendance,
  ] = useState(true);

  /*
   * Absence filters help identify members who have not attended
   * within a selected recent period.
   */
  const [search, setSearch] = useState("");
  const [
    absenceFilter,
    setAbsenceFilter,
  ] = useState("all");

  // The existing member register still represents Sunday attendance.
  // Its query and export now use the same selected reporting boundaries.
  const week = reportingWeek(anchorDate,reportingPeriods);
  const month = reportingMonthForDate(anchorDate,reportingPeriods);
  const fullRange = periodType === "monthly" ? reportingMonth(month.year,month.monthIndex,reportingPeriods)
    : periodType === "four-weeks" ? {start:addDays(week.start,-7*(SUNDAYS_PER_PAGE-1)),end:week.end}
    : week;
  const range = throughToday(fullRange,today);
  const rangeKey = range.start + ":" + range.end;
  const windowDates = useMemo(() => {
    const dates = [];
    for (let date=range.start;date<=range.end;date=addDays(date,1)) {
      if (parseDateStr(date).getDay() === 0) dates.push(date);
    }
    return dates;
  },[range.start, range.end]);
  const sundayDates = allServices ? Object.keys(weekPresence).sort() : windowDates;

  /*
   * Only active members appear in attendance.
   * Inactive members remain available in the Members directory but
   * should not continue appearing in new attendance views.
   */
  useEffect(() => {
    const unsubscribe =
      memberService.subscribe(workspace, 
        (list) => {
          setMembers(
            list.filter(
              (member) =>
                member.status !==
                "inactive"
            )
          );

          setLoadingMembers(false);
        },
        (error) => {
          console.error(
            "Error loading members:",
            error
          );

          setMembersError("Unable to load the member directory.");
          setLoadingMembers(false);
        }
      );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingAttendance(true);
    setAttendanceError("");
    const unsubscribe = subscribeToAttendanceWindow(workspace,range.start,range.end,
      ({presenceMap}) => {
        if (!active) return;
        setWeekPresence(presenceMap);
        setLoadedRange(rangeKey);
        setLoadingAttendance(false);
      },
      error => {
        if (!active) return;
        console.error("Error loading attendance:",error);
        setAttendanceError("Unable to load attendance for the selected period.");
        setWeekPresence({});
        setLoadedRange(rangeKey);
        setLoadingAttendance(false);
      }, {allServices});
    return () => {active=false;unsubscribe();};
  },[rangeKey, allServices]);

  /*
   * Three months of history is loaded separately because absence
   * filters need to know the last time each member attended.
   */
  useEffect(() => {
    const today = new Date();

    const start = new Date(today);

    start.setMonth(
      start.getMonth() - 3
    );

    const unsubscribe =
      subscribeToAttendanceWindow(workspace, 
        toDateStr(start),
        toDateStr(today),

        ({ records }) =>
          setHistoryRecords(records),

        (error) =>
          console.error(
            "Error loading attendance history:",
            error
          ),
        { allServices }
      );

    return () => unsubscribe();
  }, [allServices]);

  const goToPreviousSundays = () => setAnchorDate(periodType === "monthly" ?
    addDays(fullRange.start,-1) : addDays(anchorDate,-7));
  const goToNextSundays = () => {
    const next = periodType === "monthly" ? addDays(fullRange.end,1) : addDays(anchorDate,7);
    setAnchorDate(next > today ? today : next);
  };
  const handleDateChange = e => {
    if (e.target.value) setAnchorDate(e.target.value > today ? today : e.target.value);
  };
  const isAtLatestSunday = fullRange.end >= today;

  /*
   * Return members whose most recent recorded attendance falls
   * before the requested absence threshold.
   *
   * A member with no recorded attendance is also treated as absent.
   */
  const getMembersAbsentFor = (
    period
  ) => {
    if (period === "all") {
      return members;
    }

    const cutoff = new Date();

    if (period === "2weeks") {
      cutoff.setDate(
        cutoff.getDate() - 14
      );
    } else if (
      period === "1month"
    ) {
      cutoff.setMonth(
        cutoff.getMonth() - 1
      );
    } else if (
      period === "3months"
    ) {
      cutoff.setMonth(
        cutoff.getMonth() - 3
      );
    }

    return members.filter(
      (member) => {
        const lastPresentDate =
          historyRecords
            .filter(
              (record) =>
                Array.isArray(
                  record.presentMemberIds
                ) &&
                record.presentMemberIds.includes(
                  member.id
                )
            )
            .map(
              (record) =>
                record.date
            )
            .sort()
            .pop();

        return (
          !lastPresentDate ||
          new Date(
            lastPresentDate
          ) < cutoff
        );
      }
    );
  };

  const displayedMembers =
    (absenceFilter === "all" ? members : getMembersAbsentFor(absenceFilter))
      .filter(member => (member.fullName || "").toLowerCase().includes(search.trim().toLowerCase()));

  const filters = [
    {
      id: "all",
      label: "All",
    },
    {
      id: "2weeks",
      label: "2+ Weeks",
    },
    {
      id: "1month",
      label: "1+ Month",
    },
    {
      id: "3months",
      label: "3+ Months",
    },
  ];

  const loading =
    loadingMembers ||
    loadingAttendance || loadedRange !== rangeKey;

  if (loading) {
    return (
      <div className="bg-card border border-border rounded-2xl py-12 text-center text-[15px] text-muted-foreground">
        Loading attendance records...
      </div>
    );
  }

  const rangeLabel = formatReportingRange(range);

  return (
    <div className="min-w-0 space-y-6 animate-page-enter">
      {/* Page heading */}
      {!compact && <div>
        <p className="eyebrow mb-2 text-primary">Congregation management</p>
        <h2 className="page-heading">
          {allServices ? "Full Attendance History" : "Sunday Attendance"}
        </h2>

        <p className="mt-2 text-[15px] sm:text-base text-muted-foreground">
          {rangeLabel}
        </p>

        <p className="mt-1 text-[13px] text-muted-foreground">
          Review closed attendance records.
        </p>
      </div>}

      {/* Date navigation and export */}
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <label className="flex items-center gap-2 text-sm font-medium">Reporting period
          <select aria-label="Reporting period" value={periodType} onChange={e=>setPeriodType(e.target.value)} className="rounded-lg border border-border bg-card p-2">
            <option value="four-weeks">Four reporting weeks</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
          </select>
        </label>
        <span className="text-sm text-muted-foreground">{rangeLabel}</span>
      </div>
      {(attendanceError || membersError) && <p role="alert" className="surface-card p-3 text-sm text-destructive">{attendanceError || membersError}</p>}
      {!sundayDates.length && <p className="surface-card p-3 text-sm text-muted-foreground">No Sunday falls within this reporting period yet.</p>}
      <div className="surface-card grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={
              goToPreviousSundays
            }
            className="
              inline-flex
              items-center
              gap-1.5
              px-3
              py-2.5
              text-[14px]
              font-medium
              text-foreground
              bg-card
              border
              border-border
              rounded-xl
              hover:bg-secondary
              transition-colors
            "
          >
            <ChevronLeft
              size={15}
              strokeWidth={1.8}
            />

            Prev
          </button>

          <input
            type="date"
            aria-label="Select attendance date"
            value={anchorDate}
            max={today}
            onChange={
              handleDateChange
            }
            className="
              px-3
              py-2.5
              border
              border-border
              rounded-xl
              text-[14px]
              text-foreground
              bg-card
              outline-none
              transition
              focus:border-primary
              focus:ring-2
              focus:ring-ring/20
            "
          />

          <button
            onClick={
              goToNextSundays
            }
            disabled={
              isAtLatestSunday
            }
            className="
              inline-flex
              items-center
              gap-1.5
              px-3
              py-2.5
              text-[14px]
              font-medium
              text-foreground
              bg-card
              border
              border-border
              rounded-xl
              hover:bg-secondary
              transition-colors
              disabled:opacity-40
              disabled:cursor-not-allowed
            "
          >
            Next

            <ChevronRight
              size={15}
              strokeWidth={1.8}
            />
          </button>
        </div>

        
        <button
          disabled={!!attendanceError || !!membersError || !sundayDates.length}
          onClick={() =>
            exportAttendanceToCSV(
              displayedMembers,
              weekPresence,
              sundayDates,
              exportFilename(workspace, "Attendance Register", rangeLabel)
            )
          }
          className="
            inline-flex
            items-center
            justify-center
            gap-2
            px-4
            py-2.5
            text-[14px]
            font-medium
            text-primary-foreground
            bg-primary
            rounded-xl
            hover:bg-primary/90
            transition-colors
            self-start
            sm:self-auto
          "
        >
          <Download
            size={15}
            strokeWidth={1.8}
          />

          <span className="hidden sm:inline">
            Export CSV
          </span>

          <span className="sm:hidden">
            Export
          </span>
        </button>
        <div className="flex w-full flex-wrap items-center gap-2 sm:col-span-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input aria-label="Search register members" placeholder="Search members…" value={search} onChange={e => setSearch(e.target.value)} className="w-full rounded-lg border border-border bg-background py-2.5 pl-9 pr-3 text-sm" />
          </div>
          <select aria-label="Filter by absence" value={absenceFilter} onChange={e => setAbsenceFilter(e.target.value)} className="rounded-lg border border-border bg-background p-2.5 text-sm">
            {filters.map(filter => <option key={filter.id} value={filter.id}>{filter.id === "all" ? "All members" : `${filter.label} absent`}</option>)}
          </select>
        </div>
      </div>

      {/* Attendance table */}
      <div className="surface-card overflow-hidden">
        <div className="border-b border-border p-4">
          <h3 className="section-heading">Attendance register</h3>
          <p className="page-description mt-1">{displayedMembers.length} members shown · {allServices ? "Recorded service dates" : "Sunday services"}</p>
        </div>
        <div
          className="overflow-x-auto"
          style={{
            WebkitOverflowScrolling:
              "touch",
          }}
        >
          <table
            className="w-full"
            style={{
              minWidth: "560px",
            }}
          >
            
            <thead>
              <tr className="bg-secondary border-y border-border">
                <th
                  className="text-left px-5 py-4 font-semibold text-[13px] text-foreground sticky left-0 z-20 bg-secondary border-r border-border"
                  style={{
                    minWidth: "170px",
                    maxWidth: "200px",
                  }}
                >
                  Member
                </th>

                {sundayDates.map(
                  (dateStr) => (
                    <th
                      key={dateStr}
                      className="text-center px-3 py-3.5 font-semibold text-foreground"
                      style={{
                        minWidth:
                          "85px",
                      }}
                    >
                      <div className="text-[10px] uppercase tracking-[0.07em] font-medium text-muted-foreground">
                        {parseDateStr(
                          dateStr
                        ).toLocaleDateString(
                          "en-US",
                          {
                            month:
                              "short",
                          }
                        )}
                      </div>

                      <div className="text-[16px] font-semibold text-foreground mt-0.5">
                        {parseDateStr(
                          dateStr
                        ).getDate()}
                      </div>
                    </th>
                  )
                )}
              </tr>
            </thead>

            <tbody>
              {displayedMembers.length ===
              0 ? (
                <tr>
                  <td
                    colSpan={
                      sundayDates.length +
                      1
                    }
                    className="px-6 py-16 text-center text-[14px] text-muted-foreground"
                  >
                    {members.length ===
                    0
                      ? "No active members found. Add members from the Members tab."
                      : "No members match the selected absence filter."}
                  </td>
                </tr>
              ) : (
                displayedMembers.map(
                  (
                    member,
                    index
                  ) => {
                    /*
                     * Alternating rows are intentionally extremely subtle.
                     * Their purpose is only to help older users track a row
                     * horizontally across several Sunday columns.
                     */
                    const rowBackground = index % 2 === 0 ? "bg-card" : "bg-muted";

                    return (
                      <tr
                        key={
                          member.id
                        }
                        className={`group border-b last:border-b-0 border-border ${rowBackground} hover:bg-secondary transition-colors`}
                      >
                        <td
                          className={`px-5 py-4 font-medium text-foreground text-[14px] sticky left-0 z-10 border-r border-border ${rowBackground} group-hover:bg-secondary transition-colors`}
                          style={{
                            minWidth:
                              "170px",
                            maxWidth:
                              "200px",
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-primary">
                              {(member.fullName || "").trim().split(/\s+/).slice(0, 2).map((name) => name.charAt(0).toUpperCase()).join("") || "?"}
                            </span>
                            <span className="block truncate" title={member.fullName}>
                            {
                              member.fullName
                            }
                          </span>
                          </div>
                        </td>

                        {sundayDates.map(
                          (
                            dateStr
                          ) => {
                            const dayRecord =
                              weekPresence[
                                dateStr
                              ];

                            const hasAttendanceRecord =
                              !!dayRecord?.hasRecord;

                            const isPresent =
                              dayRecord
                                ?.members?.[
                                member
                                  .id
                              ] ===
                              true;

                            const isAbsent =
                              hasAttendanceRecord &&
                              dayRecord
                                ?.members?.[
                                member
                                  .id
                              ] ===
                                false;

                            return (
                              <td
                                key={
                                  dateStr
                                }
                                className="text-center px-3 py-3.5"
                              >
                                <div className={`mx-auto flex size-9 items-center justify-center rounded-lg ${isPresent ? "bg-success-soft" : isAbsent ? "bg-destructive-soft" : "bg-muted"}`}>
                                  {/*
                                   * These colours are retained because they
                                   * communicate attendance status rather than
                                   * serving as decorative UI colours.
                                   */}
                                  {isPresent ? (
                                    <CheckCircle
                                      size={
                                        21
                                      }
                                      strokeWidth={
                                        1.8
                                      }
                                      className="text-success"
                                      aria-label="Present"
                                    />
                                  ) : isAbsent ? (
                                    <XCircle
                                      size={
                                        21
                                      }
                                      strokeWidth={
                                        1.8
                                      }
                                      className="text-destructive"
                                      aria-label="Absent"
                                    />
                                  ) : (
                                    <MinusCircle
                                      size={
                                        21
                                      }
                                      strokeWidth={
                                        1.8
                                      }
                                      className="text-muted-foreground"
                                      aria-label="No attendance record"
                                    />
                                  )}
                                </div>
                              </td>
                            );
                          }
                        )}
                      </tr>
                    );
                  }
                )
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attendance legend */}
      <div className="surface-card flex flex-wrap gap-x-6 gap-y-3 p-4">
        {[
          {
            Icon: CheckCircle,
            cls: "text-success",
            label: "Present",
            description:
              "Member was marked present",
          },
          {
            Icon: XCircle,
            cls: "text-destructive",
            label: "Absent",
            description:
              "Attendance closed, not present",
          },
          {
            Icon: MinusCircle,
            cls: "text-muted-foreground",
            label: "No Record",
            description:
              "No attendance saved for that Sunday",
          },
        ].map(
          ({
            Icon,
            cls,
            label,
            description,
          }) => (
            <div
              key={label}
              className="flex items-center gap-2.5"
            >
              <Icon
                size={18}
                strokeWidth={1.8}
                className={cls}
              />

              <div>
                <p className="text-[13px] font-semibold text-foreground">
                  {label}
                </p>

                <p className="text-[11px] text-muted-foreground hidden sm:block mt-0.5">
                  {description}
                </p>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
// Both workspaces use the original member-by-date register.
export function AttendanceHistory({ compact = false }) {
  return <ReportingPeriodsGate>{reportingPeriods => <LegacyAttendanceTab compact={compact} reportingPeriods={reportingPeriods}/>}</ReportingPeriodsGate>;
}
export default function AttendanceTab() {
  const [take,setTake] = useState(false);
  const workspace = useOrganization();
  return <div className="space-y-4">{workspace.can("attendance.edit") && <button type="button" className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground" onClick={()=>setTake(!take)}>{take?"Back to Attendance History":"Take Attendance"}</button>}{take?<AttendanceSessions/>:<AttendanceHistory/>}</div>;
}
