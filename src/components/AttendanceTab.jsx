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

/*
 * Attendance is tracked for Sunday services only.
 *
 * Any date selected by the user is therefore converted to the Sunday
 * belonging to that week before it is used as the attendance anchor.
 */
const snapToSunday = (dateStr) => {
  const date = parseDateStr(dateStr);

  date.setDate(
    date.getDate() - date.getDay()
  );

  return toDateStr(date);
};

export default function AttendanceTab() {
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

  /*
   * `anchorSunday` represents the latest Sunday displayed in the
   * four-Sunday attendance window.
   */
  const [
    anchorSunday,
    setAnchorSunday,
  ] = useState(() =>
    snapToSunday(
      toDateStr(new Date())
    )
  );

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
  const [
    absenceFilter,
    setAbsenceFilter,
  ] = useState("all");

  /*
   * The user should never be able to navigate into a future Sunday.
   */
  const latestSunday = useMemo(
    () =>
      snapToSunday(
        toDateStr(new Date())
      ),
    []
  );

  /*
   * Build the four Sunday columns ending at the current anchor date.
   *
   * Example:
   * anchor = 27 Sep
   * columns = 6 Sep, 13 Sep, 20 Sep, 27 Sep
   */
  const sundayDates = useMemo(() => {
    const anchor =
      parseDateStr(anchorSunday);

    return Array.from(
      {
        length: SUNDAYS_PER_PAGE,
      },
      (_, index) => {
        const date =
          new Date(anchor);

        date.setDate(
          anchor.getDate() -
            (SUNDAYS_PER_PAGE -
              1 -
              index) *
              7
        );

        return toDateStr(date);
      }
    );
  }, [anchorSunday]);

  /*
   * Only active members appear in attendance.
   * Inactive members remain available in the Members directory but
   * should not continue appearing in new attendance views.
   */
  useEffect(() => {
    const unsubscribe =
      memberService.subscribe(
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

          setLoadingMembers(false);
        }
      );

    return () => unsubscribe();
  }, []);

  /*
   * Subscribe to the four Sundays currently visible on screen.
   *
   * Changing the attendance window automatically creates a new
   * subscription for that date range.
   */
  useEffect(() => {
    setLoadingAttendance(true);

    const unsubscribe =
      subscribeToAttendanceWindow(
        sundayDates[0],

        sundayDates[
          SUNDAYS_PER_PAGE - 1
        ],

        ({ presenceMap }) => {
          setWeekPresence(
            presenceMap
          );

          setLoadingAttendance(
            false
          );
        },

        (error) => {
          console.error(
            "Error loading weekly attendance:",
            error
          );

          setLoadingAttendance(
            false
          );
        }
      );

    return () => unsubscribe();
  }, [sundayDates]);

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
      subscribeToAttendanceWindow(
        toDateStr(start),
        toDateStr(today),

        ({ records }) =>
          setHistoryRecords(records),

        (error) =>
          console.error(
            "Error loading attendance history:",
            error
          )
      );

    return () => unsubscribe();
  }, []);

  const goToPreviousSundays = () => {
    const date =
      parseDateStr(anchorSunday);

    date.setDate(
      date.getDate() - 7
    );

    setAnchorSunday(
      toDateStr(date)
    );
  };

  const goToNextSundays = () => {
    const date =
      parseDateStr(anchorSunday);

    date.setDate(
      date.getDate() + 7
    );

    const next =
      toDateStr(date);

    setAnchorSunday(
      next > latestSunday
        ? latestSunday
        : next
    );
  };

  const handleDateChange = (e) => {
    const value =
      e.target.value;

    if (!value) return;

    const snapped =
      snapToSunday(value);

    setAnchorSunday(
      snapped > latestSunday
        ? latestSunday
        : snapped
    );
  };

  const isAtLatestSunday =
    anchorSunday >= latestSunday;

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
    absenceFilter === "all"
      ? members
      : getMembersAbsentFor(
          absenceFilter
        );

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
    loadingAttendance;

  if (loading) {
    return (
      <div className="bg-white border border-[#E5E5E5] rounded-2xl py-12 text-center text-[15px] text-[#777777]">
        Loading attendance records...
      </div>
    );
  }

  const rangeStart =
    parseDateStr(
      sundayDates[0]
    );

  const rangeEnd =
    parseDateStr(
      sundayDates[
        SUNDAYS_PER_PAGE - 1
      ]
    );

  const rangeLabel = `${rangeStart.toLocaleDateString(
    "en-US",
    {
      month: "short",
    }
  )} ${rangeStart.getDate()} – ${rangeEnd.toLocaleDateString(
    "en-US",
    {
      month: "short",
    }
  )} ${rangeEnd.getDate()}, ${rangeEnd.getFullYear()}`;

  return (
    <div className="space-y-7">
      {/* Page heading */}
      <div>
        <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.02em] text-[#1F1F1F]">
          Sunday Attendance
        </h2>

        <p className="mt-2 text-[15px] sm:text-base text-[#6F6F6F]">
          {rangeLabel}
        </p>

        <p className="mt-1 text-[13px] text-[#888888]">
          Attendance already closed from the attendance page
        </p>
      </div>

      {/* Date navigation and export */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
              text-[#444444]
              bg-white
              border
              border-[#DADADA]
              rounded-xl
              hover:bg-[#F6F6F6]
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
            value={anchorSunday}
            max={latestSunday}
            onChange={
              handleDateChange
            }
            className="
              px-3
              py-2.5
              border
              border-[#DADADA]
              rounded-xl
              text-[14px]
              text-[#333333]
              bg-white
              outline-none
              transition
              focus:border-[#AAAAAA]
              focus:ring-2
              focus:ring-black/5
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
              text-[#444444]
              bg-white
              border
              border-[#DADADA]
              rounded-xl
              hover:bg-[#F6F6F6]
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

        {/*
         * Export is the main action available on this page, so it uses
         * the standard dark primary button used throughout the dashboard.
         */}
        <button
          onClick={() =>
            exportAttendanceToCSV(
              displayedMembers,
              weekPresence,
              sundayDates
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
            text-white
            bg-[#1F1F1F]
            rounded-xl
            hover:bg-black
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
      </div>

      {/* Absence filters */}
      <div>
        <h3 className="text-[14px] font-semibold text-[#333333] mb-3">
          Filter by Absence
        </h3>

        <div className="flex gap-2 flex-wrap">
          {filters.map(
            (filter) => (
              <button
                key={filter.id}
                onClick={() =>
                  setAbsenceFilter(
                    filter.id
                  )
                }
                className={`px-4 py-2 rounded-xl font-medium text-[13px] transition-colors ${
                  absenceFilter ===
                  filter.id
                    ? "bg-[#1F1F1F] text-white"
                    : "bg-white border border-[#DADADA] text-[#555555] hover:bg-[#F1F1F1]"
                }`}
              >
                {filter.label}
              </button>
            )
          )}
        </div>
      </div>

      {/* Attendance table */}
      <div className="rounded-2xl border border-[#DDDDDD] bg-white overflow-hidden">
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
            {/*
             * The header uses the same light gray treatment as the other
             * dashboard tables. This gives it enough separation from the
             * white body without creating a visually heavy dark band.
             */}
            <thead>
              <tr className="bg-[#EFEFEF] border-y border-[#DEDEDE]">
                <th
                  className="text-left px-5 py-4 font-semibold text-[13px] text-[#444444] sticky left-0 z-20 bg-[#EFEFEF] border-r border-[#DEDEDE]"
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
                      className="text-center px-3 py-3.5 font-semibold text-[#444444]"
                      style={{
                        minWidth:
                          "85px",
                      }}
                    >
                      <div className="text-[10px] uppercase tracking-[0.07em] font-medium text-[#777777]">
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

                      <div className="text-[16px] font-semibold text-[#333333] mt-0.5">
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
                      SUNDAYS_PER_PAGE +
                      1
                    }
                    className="px-6 py-16 text-center text-[14px] text-[#777777]"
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
                    const rowBackground =
                      index % 2 ===
                      0
                        ? "#FFFFFF"
                        : "#FAFAFA";

                    return (
                      <tr
                        key={
                          member.id
                        }
                        className="border-b last:border-b-0 border-[#EEEEEE] hover:bg-[#F7F7F7] transition-colors"
                        style={{
                          background:
                            rowBackground,
                        }}
                      >
                        <td
                          className="px-5 py-4 font-medium text-[#333333] text-[14px] sticky left-0 z-10 border-r border-[#EEEEEE]"
                          style={{
                            minWidth:
                              "170px",
                            maxWidth:
                              "200px",
                            background:
                              rowBackground,
                          }}
                        >
                          <span className="block truncate">
                            {
                              member.fullName
                            }
                          </span>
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
                                <div className="flex items-center justify-center">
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
                                      className="text-[#367A52]"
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
                                      className="text-[#B65C5C]"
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
                                      className="text-[#BDBDBD]"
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
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {[
          {
            Icon: CheckCircle,
            cls: "text-[#367A52]",
            label: "Present",
            description:
              "Member was marked present",
          },
          {
            Icon: XCircle,
            cls: "text-[#B65C5C]",
            label: "Absent",
            description:
              "Attendance closed, not present",
          },
          {
            Icon: MinusCircle,
            cls: "text-[#BDBDBD]",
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
                <p className="text-[13px] font-semibold text-[#444444]">
                  {label}
                </p>

                <p className="text-[11px] text-[#888888] hidden sm:block mt-0.5">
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