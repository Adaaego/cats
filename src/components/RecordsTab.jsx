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

const getQuarter = (monthIndex) => Math.floor(monthIndex / 3) + 1;

export default function RecordsTab() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("all");
  const [customDate, setCustomDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth();
  const currentQuarter = getQuarter(currentMonthIndex);

  const [monthYear, setMonthYear] = useState(currentYear);
  const [monthIndex, setMonthIndex] = useState(currentMonthIndex);
  const [quarterYear, setQuarterYear] = useState(currentYear);
  const [quarterValue, setQuarterValue] = useState(currentQuarter);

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

  useEffect(() => {
    setCurrentPage(1);
  }, [filterType, customDate, monthYear, monthIndex, quarterYear, quarterValue, records]);

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return dateStr;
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
    if (Number.isNaN(date.getTime())) return dateStr;
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const calculateTotalMoneyReceived = (record) =>
    (record.offering || 0) +
    (record.childrenOffering || 0) +
    (record.contributions || 0) +
    (record.tithe || 0);

  // years that actually have records, plus the current year so the picker
  // always has something to show even before any service has been logged
  const yearsWithData = useMemo(() => {
    const years = new Set([currentYear]);
    records.forEach((record) => {
      if (!record.date) return;
      const d = new Date(record.date);
      if (!Number.isNaN(d.getTime())) years.add(d.getFullYear());
    });
    return Array.from(years)
      .filter((year) => year <= currentYear)
      .sort((a, b) => b - a);
  }, [records, currentYear]);

  const maxMonthForYear = (year) => (year === currentYear ? currentMonthIndex : 11);
  const maxQuarterForYear = (year) => (year === currentYear ? currentQuarter : 4);

  // keep the month/quarter selection from pointing at a period that hasn't
  // happened yet if the user picks an earlier year then switches back
  useEffect(() => {
    const max = maxMonthForYear(monthYear);
    if (monthIndex > max) setMonthIndex(max);
  }, [monthYear]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const max = maxQuarterForYear(quarterYear);
    if (quarterValue > max) setQuarterValue(max);
  }, [quarterYear]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredRecords = useMemo(() => {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    return records.filter((record) => {
      if (!record.date) return filterType === "all";

      const recordDate = new Date(record.date);
      if (Number.isNaN(recordDate.getTime())) {
        return filterType === "all";
      }

      const recordYear = recordDate.getFullYear();
      const recordMonth = recordDate.getMonth();

      switch (filterType) {
        case "today": {
          const normalizedRecordDate = new Date(recordYear, recordMonth, recordDate.getDate());
          return normalizedRecordDate.getTime() === today.getTime();
        }

        case "month":
          return recordYear === monthYear && recordMonth === monthIndex;

        case "quarter":
          return recordYear === quarterYear && getQuarter(recordMonth) === quarterValue;

        case "custom": {
          if (!customDate) return true;
          const selectedDate = new Date(customDate);
          const normalizedRecordDate = new Date(recordYear, recordMonth, recordDate.getDate());
          const normalizedSelectedDate = new Date(
            selectedDate.getFullYear(),
            selectedDate.getMonth(),
            selectedDate.getDate()
          );
          return normalizedRecordDate.getTime() === normalizedSelectedDate.getTime();
        }

        default:
          return true;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, filterType, customDate, monthYear, monthIndex, quarterYear, quarterValue]);

  const totals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, record) => ({
        offering: acc.offering + (record.offering || 0),
        childrenOffering: acc.childrenOffering + (record.childrenOffering || 0),
        contributions: acc.contributions + (record.contributions || 0),
        tithe: acc.tithe + (record.tithe || 0),
        children: acc.children + (record.numberChildren || 0),
        adults: acc.adults + (record.numberAdults || 0),
        attendance: acc.attendance + (record.totalAttendance || 0),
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
    totals.offering + totals.childrenOffering + totals.contributions + totals.tithe;

  const avgPerService =
    filteredRecords.length > 0 ? totalMoney / filteredRecords.length : 0;

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / ITEMS_PER_PAGE));

  const paginatedRecords = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredRecords.slice(startIndex, endIndex);
  }, [filteredRecords, currentPage]);

  const handleMonthYearChange = (e) => {
    const year = Number(e.target.value);
    setMonthYear(year);
    setMonthIndex((prev) => Math.min(prev, maxMonthForYear(year)));
    setFilterType("month");
  };

  const handleMonthChange = (e) => {
    setMonthIndex(Number(e.target.value));
    setFilterType("month");
  };

  const handleQuarterYearChange = (e) => {
    const year = Number(e.target.value);
    setQuarterYear(year);
    setQuarterValue((prev) => Math.min(prev, maxQuarterForYear(year)));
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

  const monthOptions = MONTH_NAMES.filter((_, idx) => idx <= maxMonthForYear(monthYear));
  const quarterOptions = QUARTERS.filter((q) => q.value <= maxQuarterForYear(quarterYear));

  const emptyMessage =
    records.length === 0
      ? "No service records yet."
      : "No records available for the selected period.";

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading records...
      </div>
    );
  }

  return (
    <div className="space-y-6 p-1">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
            Service Records
          </h2>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            Complete history of all Sunday and mid-week services
          </p>
        </div>

        <button
          onClick={() => exportRecordsToCSV(filteredRecords)}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm transition-colors shadow-sm self-start"
        >
          <Download size={15} />
          <span className="hidden sm:inline">Export to CSV</span>
          <span className="sm:hidden">Export</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setFilterType("all")}
          className={`h-9 sm:h-10 px-3 sm:px-4 rounded-lg font-medium text-xs sm:text-sm transition-all ${
            filterType === "all"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted text-foreground hover:bg-muted/80"
          }`}
        >
          All Time
        </button>

        <button
          onClick={() => setFilterType("today")}
          className={`h-9 sm:h-10 px-3 sm:px-4 rounded-lg font-medium text-xs sm:text-sm transition-all ${
            filterType === "today"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted text-foreground hover:bg-muted/80"
          }`}
        >
          Today
        </button>

        {/* Month filter */}
        <div
          className={`flex items-center h-9 sm:h-10 rounded-lg border shadow-sm transition-all overflow-hidden ${
            filterType === "month"
              ? "border-primary ring-2 ring-primary/15 bg-card"
              : "border-border bg-card hover:border-primary/40"
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 text-xs sm:text-sm text-muted-foreground border-r border-border h-full bg-muted/30">
            <CalendarDays size={14} />
            <span className="font-medium whitespace-nowrap hidden sm:inline">Month</span>
          </div>

          <select
            value={monthYear}
            onChange={handleMonthYearChange}
            className="h-full px-2 sm:px-2.5 text-xs sm:text-sm bg-transparent text-foreground outline-none border-r border-border"
          >
            {yearsWithData.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>

          <select
            value={monthIndex}
            onChange={handleMonthChange}
            className="h-full px-2 sm:px-2.5 text-xs sm:text-sm bg-transparent text-foreground outline-none"
          >
            {monthOptions.map((name, idx) => (
              <option key={name} value={idx}>
                {name}
              </option>
            ))}
          </select>
        </div>

        {/* Quarter filter */}
        <div
          className={`flex items-center h-9 sm:h-10 rounded-lg border shadow-sm transition-all overflow-hidden ${
            filterType === "quarter"
              ? "border-primary ring-2 ring-primary/15 bg-card"
              : "border-border bg-card hover:border-primary/40"
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 text-xs sm:text-sm text-muted-foreground border-r border-border h-full bg-muted/30">
            <CalendarDays size={14} />
            <span className="font-medium whitespace-nowrap hidden sm:inline">Quarter</span>
          </div>

          <select
            value={quarterYear}
            onChange={handleQuarterYearChange}
            className="h-full px-2 sm:px-2.5 text-xs sm:text-sm bg-transparent text-foreground outline-none border-r border-border"
          >
            {yearsWithData.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>

          <select
            value={quarterValue}
            onChange={handleQuarterChange}
            className="h-full px-2 sm:px-2.5 text-xs sm:text-sm bg-transparent text-foreground outline-none"
          >
            {quarterOptions.map((q) => (
              <option key={q.value} value={q.value}>
                {q.label} ({q.range})
              </option>
            ))}
          </select>
        </div>

        {/* Custom date */}
        <div
          className={`relative flex items-center h-9 sm:h-10 rounded-lg border shadow-sm transition-all overflow-hidden ${
            filterType === "custom"
              ? "border-primary ring-2 ring-primary/15 bg-card"
              : "border-border bg-card hover:border-primary/40"
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 text-xs sm:text-sm text-muted-foreground border-r border-border h-full bg-muted/30">
            <CalendarDays size={14} />
            <span className="font-medium whitespace-nowrap hidden sm:inline">
              Custom Date
            </span>
          </div>

          <input
            type="date"
            value={customDate}
            max={now.toISOString().split("T")[0]}
            onChange={handleCustomDateChange}
            className="h-full px-2 sm:px-3 pr-8 text-xs sm:text-sm bg-transparent text-foreground outline-none w-[130px] sm:min-w-[180px]"
          />

          {customDate && (
            <button
              type="button"
              onClick={clearCustomDate}
              className="absolute right-1.5 inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              aria-label="Clear custom date"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {filterType === "custom" && customDate && (
          <span className="text-xs sm:text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              {formatDateShort(customDate)}
            </span>
          </span>
        )}
      </div>

      {filteredRecords.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              icon: <Wallet size={16} />,
              label: "Total Sum",
              value: totalMoney.toFixed(2),
              cls: "text-secondary",
            },
            {
              icon: <Users size={16} />,
              label: "Attendance",
              value: totals.attendance,
              cls: "text-primary",
            },
            {
              icon: <BookOpen size={16} />,
              label: "Services",
              value: filteredRecords.length,
              cls: "text-foreground",
            },
            {
              icon: <TrendingUp size={16} />,
              label: "Avg / Service",
              value: avgPerService.toFixed(2),
              cls: "text-accent",
            },
          ].map(({ icon, label, value, cls }) => (
            <div
              key={label}
              className="bg-card rounded-xl p-4 sm:p-5 border border-border shadow-sm"
            >
              <div className="flex items-center gap-1.5 sm:gap-2 text-muted-foreground mb-1.5 sm:mb-2">
                {icon}
                <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wide">
                  {label}
                </p>
              </div>
              <p className={`text-xl sm:text-2xl font-bold ${cls}`}>{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="hidden md:block overflow-x-auto rounded-xl border border-border shadow-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-primary text-primary-foreground">
              {[
                { label: "Date", align: "left" },
                { label: "Service Type", align: "left" },
                { label: "Offering", align: "right" },
                { label: "Children Offering", align: "right" },
                { label: "Contributions", align: "right" },
                { label: "Tithe", align: "right" },
                { label: "Children", align: "right" },
                { label: "Adults", align: "right" },
                { label: "Total Attendance", align: "right" },
                { label: "Total Sum", align: "right" },
              ].map(({ label, align }) => (
                <th
                  key={label}
                  className={`px-6 py-4 font-semibold text-sm whitespace-nowrap ${
                    align === "right" ? "text-right" : "text-left"
                  }`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {paginatedRecords.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-6 py-16 text-center text-muted-foreground text-sm"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              paginatedRecords.map((record, idx) => (
                <tr
                  key={record.id}
                  className={`border-b border-border transition-colors hover:bg-muted/40 ${
                    idx % 2 !== 0 ? "bg-muted/20" : ""
                  }`}
                >
                  <td className="px-6 py-4 text-foreground font-medium text-sm whitespace-nowrap">
                    {formatDate(record.date)}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    {record.type === "sunday-service" ||
                    record.serviceType === "sunday" ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-secondary/20 text-secondary-foreground">
                        <Sun size={11} /> Sunday
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-accent/20 text-accent-foreground">
                        <Moon size={11} /> Midweek
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground tabular-nums">
                    {(record.offering || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground tabular-nums">
                    {(record.childrenOffering || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground tabular-nums">
                    {(record.contributions || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground tabular-nums">
                    {(record.tithe || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground tabular-nums">
                    {record.numberChildren || 0}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground tabular-nums">
                    {record.numberAdults || 0}
                  </td>
                  <td className="px-6 py-4 text-right text-sm font-medium text-foreground tabular-nums">
                    {record.totalAttendance || 0}
                  </td>
                  <td className="px-6 py-4 text-right text-sm font-semibold text-secondary tabular-nums">
                    {calculateTotalMoneyReceived(record).toFixed(2)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {paginatedRecords.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-5 py-12 text-center text-muted-foreground text-sm">
            {emptyMessage}
          </div>
        ) : (
          paginatedRecords.map((record) => {
            const total = calculateTotalMoneyReceived(record);
            const isSunday =
              record.type === "sunday-service" || record.serviceType === "sunday";

            return (
              <div
                key={record.id}
                className="rounded-xl border border-border bg-card p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">
                    {formatDateShort(record.date)}
                  </p>
                  {isSunday ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-secondary/20 text-secondary-foreground">
                      <Sun size={10} /> Sunday
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-accent/20 text-accent-foreground">
                      <Moon size={10} /> Midweek
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  {[
                    ["Offering", (record.offering || 0).toFixed(2)],
                    [
                      "Children Offering",
                      (record.childrenOffering || 0).toFixed(2),
                    ],
                    ["Contributions", (record.contributions || 0).toFixed(2)],
                    ["Tithe", (record.tithe || 0).toFixed(2)],
                  ].map(([label, val]) => (
                    <div key={label}>
                      <p className="text-muted-foreground">{label}</p>
                      <p className="font-medium text-foreground tabular-nums">
                        {val}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border text-xs">
                  <span className="text-muted-foreground">
                    Attendance:{" "}
                    <span className="font-medium text-foreground">
                      {record.totalAttendance || 0}
                    </span>{" "}
                    <span className="text-muted-foreground/60">
                      ({record.numberAdults || 0} adults,{" "}
                      {record.numberChildren || 0} children)
                    </span>
                  </span>
                  <span className="font-bold text-secondary tabular-nums text-sm">
                    {total.toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {filteredRecords.length > ITEMS_PER_PAGE && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <p className="text-sm text-muted-foreground">
            Showing{" "}
            <span className="font-medium text-foreground">
              {(currentPage - 1) * ITEMS_PER_PAGE + 1}
            </span>{" "}
            to{" "}
            <span className="font-medium text-foreground">
              {Math.min(currentPage * ITEMS_PER_PAGE, filteredRecords.length)}
            </span>{" "}
            of{" "}
            <span className="font-medium text-foreground">
              {filteredRecords.length}
            </span>{" "}
            records
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              <ChevronLeft size={14} />
              Previous
            </button>

            <span className="text-sm text-foreground font-medium px-2">
              Page {currentPage} of {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setCurrentPage((prev) => Math.min(prev + 1, totalPages))
              }
              disabled={currentPage === totalPages}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted"
            >
              Next
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {paginatedRecords.some(
        (r) => Array.isArray(r.additionalInformation) && r.additionalInformation.length > 0
      ) && (
        <div className="rounded-xl border border-border p-5 sm:p-6 bg-card shadow-sm">
          <h3 className="text-lg sm:text-xl font-bold text-foreground mb-5 sm:mb-6">
            Additional Information
          </h3>

          <div className="space-y-5 sm:space-y-6">
            {paginatedRecords.map(
              (record) =>
                Array.isArray(record.additionalInformation) &&
                record.additionalInformation.length > 0 && (
                  <div
                    key={record.id}
                    className="border-l-4 border-secondary pl-4 sm:pl-6 py-2"
                  >
                    <p className="text-sm font-semibold text-foreground mb-3">
                      {formatDate(record.date)}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-sm">
                      {record.additionalInformation.map((field, idx) => (
                        <div key={idx}>
                          <p className="font-medium text-foreground">
                            {field.name}
                          </p>
                          <p className="text-muted-foreground text-xs mt-0.5">
                            {field.value}
                          </p>
                        </div>
                      ))}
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