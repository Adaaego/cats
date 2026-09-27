import { useEffect, useMemo, useState } from "react";

import {
  Download,
  Wallet,
  Users,
  BookOpen,
  TrendingUp,
  Sun,
  Moon,
  CalendarDays,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { subscribeToServiceRecords } from "../Lib/serviceRecords";
import { exportRecordsToCSV } from "../Lib/csvExports";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const QUARTERS = [
  { value: 1, label: "Q1", range: "Jan - Mar" },
  { value: 2, label: "Q2", range: "Apr - Jun" },
  { value: 3, label: "Q3", range: "Jul - Sep" },
  { value: 4, label: "Q4", range: "Oct - Dec" },
];

const ITEMS_PER_PAGE = 20;

const getQuarter = (monthIndex) =>
  Math.floor(monthIndex / 3) + 1;

export default function RecordsTab() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  /*
   * `filterType` determines which date filter currently controls
   * the records shown on screen.
   *
   * Supported values:
   * all, today, month, quarter, custom
   */
  const [filterType, setFilterType] = useState("all");
  const [customDate, setCustomDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth();
  const currentQuarter = getQuarter(currentMonthIndex);

  const [monthYear, setMonthYear] = useState(currentYear);
  const [monthIndex, setMonthIndex] =
    useState(currentMonthIndex);

  const [quarterYear, setQuarterYear] =
    useState(currentYear);

  const [quarterValue, setQuarterValue] =
    useState(currentQuarter);

  /*
   * Service records are subscribed to in real time so the page
   * updates automatically when new service records are created.
   */
  useEffect(() => {
    const unsubscribe = subscribeToServiceRecords(
      (data) => {
        setRecords(data);
        setLoading(false);
      },
      (error) => {
        console.error("Error loading records:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  /*
   * Changing a filter should always return the user to page one.
   * This avoids situations where the previous page number does not
   * exist in the newly filtered result set.
   */
  useEffect(() => {
    setCurrentPage(1);
  }, [
    filterType,
    customDate,
    monthYear,
    monthIndex,
    quarterYear,
    quarterValue,
    records,
  ]);

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";

    const date = new Date(dateStr);

    if (Number.isNaN(date.getTime())) {
      return dateStr;
    }

    return date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const formatDateShort = (dateStr) => {
    if (!dateStr) return "-";

    const date = new Date(dateStr);

    if (Number.isNaN(date.getTime())) {
      return dateStr;
    }

    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  /*
   * Calculates all money received during a service.
   *
   * Keep this calculation centralised so the desktop table,
   * mobile cards and summary figures use the same definition.
   */
  const calculateTotalMoneyReceived = (record) =>
    (record.offering || 0) +
    (record.childrenOffering || 0) +
    (record.contributions || 0) +
    (record.tithe || 0);

  /*
   * Only show years that actually contain records, while also
   * including the current year so the picker works before the
   * first service record of a new year has been created.
   */
  const yearsWithData = useMemo(() => {
    const years = new Set([currentYear]);

    records.forEach((record) => {
      if (!record.date) return;

      const date = new Date(record.date);

      if (!Number.isNaN(date.getTime())) {
        years.add(date.getFullYear());
      }
    });

    return Array.from(years)
      .filter((year) => year <= currentYear)
      .sort((a, b) => b - a);
  }, [records, currentYear]);

  /*
   * Prevent filters from pointing to a month or quarter
   * that has not happened yet in the current year.
   */
  const maxMonthForYear = (year) =>
    year === currentYear ? currentMonthIndex : 11;

  const maxQuarterForYear = (year) =>
    year === currentYear ? currentQuarter : 4;

  useEffect(() => {
    const max = maxMonthForYear(monthYear);

    if (monthIndex > max) {
      setMonthIndex(max);
    }
  }, [monthYear]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const max = maxQuarterForYear(quarterYear);

    if (quarterValue > max) {
      setQuarterValue(max);
    }
  }, [quarterYear]); // eslint-disable-line react-hooks/exhaustive-deps

  /*
   * Apply the active date filter before calculating summary values
   * and pagination. Everything on the page therefore reflects the
   * same filtered data set.
   */
  const filteredRecords = useMemo(() => {
    const today = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );

    return records.filter((record) => {
      if (!record.date) {
        return filterType === "all";
      }

      const recordDate = new Date(record.date);

      if (Number.isNaN(recordDate.getTime())) {
        return filterType === "all";
      }

      const recordYear = recordDate.getFullYear();
      const recordMonth = recordDate.getMonth();

      switch (filterType) {
        case "today": {
          const normalizedRecordDate = new Date(
            recordYear,
            recordMonth,
            recordDate.getDate()
          );

          return (
            normalizedRecordDate.getTime() ===
            today.getTime()
          );
        }

        case "month":
          return (
            recordYear === monthYear &&
            recordMonth === monthIndex
          );

        case "quarter":
          return (
            recordYear === quarterYear &&
            getQuarter(recordMonth) === quarterValue
          );

        case "custom": {
          if (!customDate) return true;

          const selectedDate = new Date(customDate);

          const normalizedRecordDate = new Date(
            recordYear,
            recordMonth,
            recordDate.getDate()
          );

          const normalizedSelectedDate = new Date(
            selectedDate.getFullYear(),
            selectedDate.getMonth(),
            selectedDate.getDate()
          );

          return (
            normalizedRecordDate.getTime() ===
            normalizedSelectedDate.getTime()
          );
        }

        default:
          return true;
      }
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    records,
    filterType,
    customDate,
    monthYear,
    monthIndex,
    quarterYear,
    quarterValue,
  ]);

  /*
   * Summary values are calculated from filtered records rather
   * than all records so they always match what the user is viewing.
   */
  const totals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, record) => ({
        offering:
          acc.offering + (record.offering || 0),

        childrenOffering:
          acc.childrenOffering +
          (record.childrenOffering || 0),

        contributions:
          acc.contributions +
          (record.contributions || 0),

        tithe:
          acc.tithe + (record.tithe || 0),

        children:
          acc.children +
          (record.numberChildren || 0),

        adults:
          acc.adults +
          (record.numberAdults || 0),

        attendance:
          acc.attendance +
          (record.totalAttendance || 0),
      }),
      {
        offering: 0,
        childrenOffering: 0,
        contributions: 0,
        tithe: 0,
        children: 0,
        adults: 0,
        attendance: 0,
      }
    );
  }, [filteredRecords]);

  const totalMoney =
    totals.offering +
    totals.childrenOffering +
    totals.contributions +
    totals.tithe;

  const avgPerService =
    filteredRecords.length > 0
      ? totalMoney / filteredRecords.length
      : 0;

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredRecords.length / ITEMS_PER_PAGE
    )
  );

  const paginatedRecords = useMemo(() => {
    const startIndex =
      (currentPage - 1) * ITEMS_PER_PAGE;

    const endIndex =
      startIndex + ITEMS_PER_PAGE;

    return filteredRecords.slice(
      startIndex,
      endIndex
    );
  }, [filteredRecords, currentPage]);

  const handleMonthYearChange = (e) => {
    const year = Number(e.target.value);

    setMonthYear(year);

    setMonthIndex((previous) =>
      Math.min(
        previous,
        maxMonthForYear(year)
      )
    );

    setFilterType("month");
  };

  const handleMonthChange = (e) => {
    setMonthIndex(Number(e.target.value));
    setFilterType("month");
  };

  const handleQuarterYearChange = (e) => {
    const year = Number(e.target.value);

    setQuarterYear(year);

    setQuarterValue((previous) =>
      Math.min(
        previous,
        maxQuarterForYear(year)
      )
    );

    setFilterType("quarter");
  };

  const handleQuarterChange = (e) => {
    setQuarterValue(Number(e.target.value));
    setFilterType("quarter");
  };

  const handleCustomDateChange = (e) => {
    const value = e.target.value;

    setCustomDate(value);
    setFilterType(value ? "custom" : "all");
  };

  const clearCustomDate = () => {
    setCustomDate("");
    setFilterType("all");
  };

  const monthOptions = MONTH_NAMES.filter(
    (_, index) =>
      index <= maxMonthForYear(monthYear)
  );

  const quarterOptions = QUARTERS.filter(
    (quarter) =>
      quarter.value <=
      maxQuarterForYear(quarterYear)
  );

  const emptyMessage =
    records.length === 0
      ? "No service records yet."
      : "No records available for the selected period.";

  if (loading) {
    return (
      <div className="bg-white border border-[#E5E5E5] rounded-2xl py-12 text-center text-[15px] text-[#777777]">
        Loading records...
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Page heading and primary action */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.02em] text-[#1F1F1F]">
            Service Records
          </h2>

          <p className="mt-2 text-[15px] sm:text-base text-[#6F6F6F] leading-relaxed">
            Complete history of all Sunday and
            mid-week services
          </p>
        </div>

        {/*
         * Primary actions across the dashboard use a dark button
         * treatment. This provides strong contrast without introducing
         * unnecessary decorative colours.
         */}
        <button
          onClick={() =>
            exportRecordsToCSV(filteredRecords)
          }
          className="
            inline-flex
            items-center
            justify-center
            gap-2
            px-4
            py-2.5
            rounded-xl
            bg-[#1F1F1F]
            text-white
            text-[14px]
            font-medium
            hover:bg-black
            transition-colors
            self-start
          "
        >
          <Download
            size={16}
            strokeWidth={1.8}
          />

          <span className="hidden sm:inline">
            Export to CSV
          </span>

          <span className="sm:hidden">
            Export
          </span>
        </button>
      </div>

      {/* Date filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          onClick={() => setFilterType("all")}
          className={`h-10 px-4 rounded-xl font-medium text-[14px] transition-colors ${
            filterType === "all"
              ? "bg-[#1F1F1F] text-white"
              : "bg-white border border-[#DDDDDD] text-[#444444] hover:bg-[#F1F1F1]"
          }`}
        >
          All Time
        </button>

        <button
          onClick={() => setFilterType("today")}
          className={`h-10 px-4 rounded-xl font-medium text-[14px] transition-colors ${
            filterType === "today"
              ? "bg-[#1F1F1F] text-white"
              : "bg-white border border-[#DDDDDD] text-[#444444] hover:bg-[#F1F1F1]"
          }`}
        >
          Today
        </button>

        {/* Month filter */}
        <div
          className={`flex items-center h-10 rounded-xl border transition-all overflow-hidden ${
            filterType === "month"
              ? "border-[#1F1F1F] bg-white ring-2 ring-black/5"
              : "border-[#DDDDDD] bg-white hover:border-[#BDBDBD]"
          }`}
        >
          <div className="flex items-center gap-2 px-3 text-[13px] text-[#666666] border-r border-[#E5E5E5] h-full bg-[#F6F6F6]">
            <CalendarDays
              size={15}
              strokeWidth={1.8}
            />

            <span className="font-medium whitespace-nowrap hidden sm:inline">
              Month
            </span>
          </div>

          <select
            value={monthYear}
            onChange={handleMonthYearChange}
            className="h-full px-2.5 text-[13px] bg-white text-[#333333] outline-none border-r border-[#E5E5E5]"
          >
            {yearsWithData.map((year) => (
              <option
                key={year}
                value={year}
              >
                {year}
              </option>
            ))}
          </select>

          <select
            value={monthIndex}
            onChange={handleMonthChange}
            className="h-full px-2.5 text-[13px] bg-white text-[#333333] outline-none"
          >
            {monthOptions.map(
              (name, index) => (
                <option
                  key={name}
                  value={index}
                >
                  {name}
                </option>
              )
            )}
          </select>
        </div>

        {/* Quarter filter */}
        <div
          className={`flex items-center h-10 rounded-xl border transition-all overflow-hidden ${
            filterType === "quarter"
              ? "border-[#1F1F1F] bg-white ring-2 ring-black/5"
              : "border-[#DDDDDD] bg-white hover:border-[#BDBDBD]"
          }`}
        >
          <div className="flex items-center gap-2 px-3 text-[13px] text-[#666666] border-r border-[#E5E5E5] h-full bg-[#F6F6F6]">
            <CalendarDays
              size={15}
              strokeWidth={1.8}
            />

            <span className="font-medium whitespace-nowrap hidden sm:inline">
              Quarter
            </span>
          </div>

          <select
            value={quarterYear}
            onChange={
              handleQuarterYearChange
            }
            className="h-full px-2.5 text-[13px] bg-white text-[#333333] outline-none border-r border-[#E5E5E5]"
          >
            {yearsWithData.map((year) => (
              <option
                key={year}
                value={year}
              >
                {year}
              </option>
            ))}
          </select>

          <select
            value={quarterValue}
            onChange={handleQuarterChange}
            className="h-full px-2.5 text-[13px] bg-white text-[#333333] outline-none"
          >
            {quarterOptions.map(
              (quarter) => (
                <option
                  key={quarter.value}
                  value={quarter.value}
                >
                  {quarter.label} (
                  {quarter.range})
                </option>
              )
            )}
          </select>
        </div>

        {/* Custom date filter */}
        <div
          className={`relative flex items-center h-10 rounded-xl border transition-all overflow-hidden ${
            filterType === "custom"
              ? "border-[#1F1F1F] bg-white ring-2 ring-black/5"
              : "border-[#DDDDDD] bg-white hover:border-[#BDBDBD]"
          }`}
        >
          <div className="flex items-center gap-2 px-3 text-[13px] text-[#666666] border-r border-[#E5E5E5] h-full bg-[#F6F6F6]">
            <CalendarDays
              size={15}
              strokeWidth={1.8}
            />

            <span className="font-medium whitespace-nowrap hidden sm:inline">
              Custom Date
            </span>
          </div>

          <input
            type="date"
            value={customDate}
            max={
              now
                .toISOString()
                .split("T")[0]
            }
            onChange={
              handleCustomDateChange
            }
            className="h-full px-3 pr-9 text-[13px] bg-white text-[#333333] outline-none w-[145px] sm:min-w-[180px]"
          />

          {customDate && (
            <button
              type="button"
              onClick={clearCustomDate}
              className="absolute right-1.5 inline-flex items-center justify-center w-6 h-6 rounded-md text-[#777777] hover:bg-[#F1F1F1] hover:text-black transition-colors"
              aria-label="Clear custom date"
            >
              <X
                size={13}
                strokeWidth={1.8}
              />
            </button>
          )}
        </div>

        {filterType === "custom" &&
          customDate && (
            <span className="text-[13px] text-[#777777]">
              <span className="font-medium text-[#333333]">
                {formatDateShort(
                  customDate
                )}
              </span>
            </span>
          )}
      </div>

      {/* Summary cards */}
      {filteredRecords.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              icon: (
                <Wallet
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Total Sum",
              value: totalMoney.toFixed(2),
            },
            {
              icon: (
                <Users
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Attendance",
              value: totals.attendance,
            },
            {
              icon: (
                <BookOpen
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Services",
              value:
                filteredRecords.length,
            },
            {
              icon: (
                <TrendingUp
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Avg / Service",
              value:
                avgPerService.toFixed(2),
            },
          ].map(
            ({ icon, label, value }) => (
              <div
                key={label}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E5E5E5]"
              >
                {/*
                 * All summary icons use the same neutral treatment.
                 * The values themselves provide hierarchy rather than
                 * relying on multiple decorative colours.
                 */}
                <div className="w-9 h-9 rounded-lg bg-[#F6F6F6] text-black flex items-center justify-center mb-4">
                  {icon}
                </div>

                <p className="text-[11px] sm:text-[12px] font-medium uppercase tracking-[0.07em] text-[#777777]">
                  {label}
                </p>

                <p className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[#1F1F1F] mt-1.5">
                  {value}
                </p>
              </div>
            )
          )}
        </div>
      )}

      {/* Desktop records table */}
      <div className="hidden md:block overflow-x-auto bg-white rounded-2xl border border-[#DDDDDD]">
        <table className="w-full">
          {/*
           * The table header uses a slightly darker neutral surface and
           * stronger borders so it is visually distinct from both the
           * page background and table rows.
           */}
          <thead>
            <tr className="bg-[#EFEFEF] border-y border-[#DEDEDE]">
              {[
                {
                  label: "Date",
                  align: "left",
                },
                {
                  label: "Service Type",
                  align: "left",
                },
                {
                  label: "Offering",
                  align: "right",
                },
                {
                  label:
                    "Children Offering",
                  align: "right",
                },
                {
                  label: "Contributions",
                  align: "right",
                },
                {
                  label: "Tithe",
                  align: "right",
                },
                {
                  label: "Children",
                  align: "right",
                },
                {
                  label: "Adults",
                  align: "right",
                },
                {
                  label:
                    "Total Attendance",
                  align: "right",
                },
                {
                  label: "Total Sum",
                  align: "right",
                },
              ].map(
                ({ label, align }) => (
                  <th
                    key={label}
                    className={`px-6 py-4 text-[13px] font-semibold text-[#444444] whitespace-nowrap ${
                      align === "right"
                        ? "text-right"
                        : "text-left"
                    }`}
                  >
                    {label}
                  </th>
                )
              )}
            </tr>
          </thead>

          <tbody>
            {paginatedRecords.length ===
            0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-6 py-16 text-center text-[14px] text-[#777777]"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              paginatedRecords.map(
                (record) => {
                  const isSunday =
                    record.type ===
                      "sunday-service" ||
                    record.serviceType ===
                      "sunday";

                  return (
                    <tr
                      key={record.id}
                      className="border-b last:border-b-0 border-[#EEEEEE] hover:bg-[#FAFAFA] transition-colors"
                    >
                      <td className="px-6 py-4 text-[#333333] font-medium text-[14px] whitespace-nowrap">
                        {formatDate(
                          record.date
                        )}
                      </td>

                      <td className="px-6 py-4 text-[14px]">
                        {/*
                         * Sunday and Midweek are distinguished by icon
                         * and text rather than unrelated colours.
                         */}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium bg-[#F6F6F6] border border-[#E5E5E5] text-[#333333]">
                          {isSunday ? (
                            <Sun
                              size={12}
                              strokeWidth={
                                1.8
                              }
                            />
                          ) : (
                            <Moon
                              size={12}
                              strokeWidth={
                                1.8
                              }
                            />
                          )}

                          {isSunday
                            ? "Sunday"
                            : "Midweek"}
                        </span>
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-[#444444] tabular-nums">
                        {(
                          record.offering ||
                          0
                        ).toFixed(2)}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-[#444444] tabular-nums">
                        {(
                          record.childrenOffering ||
                          0
                        ).toFixed(2)}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-[#444444] tabular-nums">
                        {(
                          record.contributions ||
                          0
                        ).toFixed(2)}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-[#444444] tabular-nums">
                        {(
                          record.tithe || 0
                        ).toFixed(2)}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-[#444444] tabular-nums">
                        {record.numberChildren ||
                          0}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-[#444444] tabular-nums">
                        {record.numberAdults ||
                          0}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] font-medium text-[#333333] tabular-nums">
                        {record.totalAttendance ||
                          0}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] font-semibold text-[#1F1F1F] tabular-nums">
                        {calculateTotalMoneyReceived(
                          record
                        ).toFixed(2)}
                      </td>
                    </tr>
                  );
                }
              )
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile record cards */}
      <div className="md:hidden space-y-3">
        {paginatedRecords.length === 0 ? (
          <div className="rounded-2xl border border-[#E5E5E5] bg-white px-5 py-12 text-center text-[14px] text-[#777777]">
            {emptyMessage}
          </div>
        ) : (
          paginatedRecords.map((record) => {
            const total =
              calculateTotalMoneyReceived(
                record
              );

            const isSunday =
              record.type ===
                "sunday-service" ||
              record.serviceType ===
                "sunday";

            return (
              <div
                key={record.id}
                className="rounded-2xl border border-[#E5E5E5] bg-white p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold text-[#1F1F1F]">
                    {formatDateShort(
                      record.date
                    )}
                  </p>

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F6F6F6] border border-[#E5E5E5] text-[#333333]">
                    {isSunday ? (
                      <Sun
                        size={11}
                        strokeWidth={1.8}
                      />
                    ) : (
                      <Moon
                        size={11}
                        strokeWidth={1.8}
                      />
                    )}

                    {isSunday
                      ? "Sunday"
                      : "Midweek"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                  {[
                    [
                      "Offering",
                      (
                        record.offering || 0
                      ).toFixed(2),
                    ],
                    [
                      "Children Offering",
                      (
                        record.childrenOffering ||
                        0
                      ).toFixed(2),
                    ],
                    [
                      "Contributions",
                      (
                        record.contributions ||
                        0
                      ).toFixed(2),
                    ],
                    [
                      "Tithe",
                      (
                        record.tithe || 0
                      ).toFixed(2),
                    ],
                  ].map(
                    ([label, value]) => (
                      <div key={label}>
                        <p className="text-[#777777]">
                          {label}
                        </p>

                        <p className="font-medium text-[#333333] tabular-nums mt-0.5">
                          {value}
                        </p>
                      </div>
                    )
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#EEEEEE] text-[13px]">
                  <span className="text-[#777777]">
                    Attendance:{" "}
                    <span className="font-medium text-[#333333]">
                      {record.totalAttendance ||
                        0}
                    </span>{" "}
                    <span className="text-[#999999]">
                      (
                      {record.numberAdults ||
                        0}{" "}
                      adults,{" "}
                      {record.numberChildren ||
                        0}{" "}
                      children)
                    </span>
                  </span>

                  <span className="font-semibold text-[#1F1F1F] tabular-nums whitespace-nowrap">
                    {total.toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {filteredRecords.length >
        ITEMS_PER_PAGE && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-[#E5E5E5] bg-white px-4 py-3">
          <p className="text-[14px] text-[#777777]">
            Showing{" "}
            <span className="font-medium text-[#333333]">
              {(currentPage - 1) *
                ITEMS_PER_PAGE +
                1}
            </span>{" "}
            to{" "}
            <span className="font-medium text-[#333333]">
              {Math.min(
                currentPage *
                  ITEMS_PER_PAGE,
                filteredRecords.length
              )}
            </span>{" "}
            of{" "}
            <span className="font-medium text-[#333333]">
              {filteredRecords.length}
            </span>{" "}
            records
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setCurrentPage(
                  (previous) =>
                    Math.max(
                      previous - 1,
                      1
                    )
                )
              }
              disabled={currentPage === 1}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#DADADA] bg-white text-[14px] font-medium text-[#444444] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F6F6F6] transition-colors"
            >
              <ChevronLeft
                size={14}
                strokeWidth={1.8}
              />
              Previous
            </button>

            <span className="text-[14px] text-[#444444] font-medium px-2">
              Page {currentPage} of{" "}
              {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setCurrentPage(
                  (previous) =>
                    Math.min(
                      previous + 1,
                      totalPages
                    )
                )
              }
              disabled={
                currentPage === totalPages
              }
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#DADADA] bg-white text-[14px] font-medium text-[#444444] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F6F6F6] transition-colors"
            >
              Next
              <ChevronRight
                size={14}
                strokeWidth={1.8}
              />
            </button>
          </div>
        </div>
      )}

      {/* Additional information attached to service records */}
      {paginatedRecords.some(
        (record) =>
          Array.isArray(
            record.additionalInformation
          ) &&
          record.additionalInformation
            .length > 0
      ) && (
        <div className="rounded-2xl border border-[#E5E5E5] p-5 sm:p-6 bg-white">
          <h3 className="text-[19px] sm:text-[20px] font-semibold text-[#1F1F1F] mb-5">
            Additional Information
          </h3>

          <div className="space-y-5 sm:space-y-6">
            {paginatedRecords.map(
              (record) =>
                Array.isArray(
                  record.additionalInformation
                ) &&
                record
                  .additionalInformation
                  .length > 0 && (
                  <div
                    key={record.id}
                    className="border-l-2 border-[#1F1F1F] pl-4 sm:pl-5 py-1"
                  >
                    <p className="text-[14px] font-semibold text-[#333333] mb-3">
                      {formatDate(
                        record.date
                      )}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      {record.additionalInformation.map(
                        (field, index) => (
                          <div key={index}>
                            <p className="text-[14px] font-medium text-[#333333]">
                              {field.name}
                            </p>

                            <p className="text-[13px] text-[#777777] mt-0.5">
                              {field.value}
                            </p>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )
            )}
          </div>
        </div>
      )}
    </div>
  );
}