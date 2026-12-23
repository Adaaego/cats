import ReportingPeriodsGate from "./ReportingPeriodsGate";
import { dateKey, todayDate, reportingWeek, reportingMonths, reportingMonthForDate, throughToday, containsDate, formatReportingRange, localDate } from "../Lib/reportingPeriods";
import ServiceRecordDetail from "./ServiceRecordDetail";
import WeeklyCollectionsReport from "./WeeklyCollectionsReport";
import { exportTitle, exportFilename } from "../Lib/exportNaming";
import { loadServiceHistory } from "../Lib/serviceHistoryService";
import { resolveColumns, historyHeaders, displayCollection, collectionValue } from "../Lib/serviceHistoryColumns";
import { useOrganization } from "../firebase/organizationContext";
import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

import {
  Download,
  FileText,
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
import { exportRecordsToCSV, createServiceLabeler, sortServiceRecords } from "../Lib/csvExports";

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

const formatMoney = (value) => `GH₵ ${value.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getQuarter = (monthIndex) =>
  Math.floor(monthIndex / 3) + 1;

function RecordsTabContent({ reportingPeriods }) {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const reduceMotion = useReducedMotion();
  const [records, setRecords] = useState([]);
  const [weeklyReportOpen, setWeeklyReportOpen] = useState(false);
  const [recordsError, setRecordsError] = useState("");
  // Keep the register mounted logically so returning from a detail retains filters.
  const [selectedRecordId, setSelectedRecordId] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const columns = history ? resolveColumns(history.columns, history.options) : [];
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const organizationId = workspace.organizationId;
  const authorized = workspace.authorized;
  useEffect(() => {
    if (!authorized || !organizationId) return;
    let active = true;
    setHistory(null);
    setHistoryError('');
    // A server read can remain pending during connectivity problems. Surface
    // a retry instead of leaving the register indefinitely behind a spinner.
    const timer = setTimeout(() => {
      if (active) setHistoryError('Service history configuration is taking too long to load. Check your connection and retry.');
    }, 12000);
    loadServiceHistory(workspace).then(data => {
      if (active) { setHistory(data); setHistoryError(''); }
    }).catch(err => {
      if (active) {
        console.error('Error loading service history configuration:', err);
        setHistoryError(err?.message || 'Unable to load service history configuration.');
      }
    }).finally(() => clearTimeout(timer));
    // Ignore responses from a previous parish or retry. Never substitute
    // default columns for a failed read of a saved configuration.
    return () => { active = false; clearTimeout(timer); };
  }, [organizationId, authorized, historyAttempt]);

  const [serviceFilter, setServiceFilter] = useState("all");
  const serviceLabel = useMemo(() => createServiceLabeler(records), [records]);
  const [loading, setLoading] = useState(true);

  /*
   * `filterType` determines which date filter currently controls
   * the records shown on screen.
   *
   * Supported values:
   * all, today, week, month, quarter, year, custom
   */
  const [filterType, setFilterType] = useState("all");
  const [customDate, setCustomDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const now = new Date();
  const today = todayDate(now);
  const [weekDate, setWeekDate] = useState(today);
  const {year: currentYear, monthIndex: currentMonthIndex} = reportingMonthForDate(today, reportingPeriods);
  const currentQuarter = getQuarter(currentMonthIndex);

  const [yearValue, setYearValue] = useState(currentYear);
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
    const unsubscribe = subscribeToServiceRecords(workspace, 
      (data) => {
        setRecords(data);
        setLoading(false);
      },
      (error) => {
        console.error("Error loading records:", error);
        // Do not export potentially incomplete financial figures after a failed read.
        setRecordsError("Unable to load service records or attendance. Refresh the page and try again.");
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
    serviceFilter,
    filterType,
    customDate, weekDate, yearValue,
    monthYear,
    monthIndex,
    quarterYear,
    quarterValue,
  ]);

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";

    const key = dateKey(dateStr);
    const date = key ? localDate(key) : new Date(NaN);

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

    const key = dateKey(dateStr);
    const date = key ? localDate(key) : new Date(NaN);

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
    record.totalAmount ?? ((record.offering || 0) + (record.childrenOffering || 0) + (record.contributions || 0) + (record.tithe || 0));

  /*
   * Only show years that actually contain records, while also
   * including the current year so the picker works before the
   * first service record of a new year has been created.
   */
  const yearsWithData = useMemo(() => {
    const years = new Set([currentYear]);

    records.forEach((record) => {
      if (!record.date) return;

      const month = reportingMonthForDate(record.date, reportingPeriods);
      if (month) years.add(month.year);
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
  const activeRange = throughToday(
    filterType === "today" ? {start:today,end:today}
      : filterType === "week" ? reportingWeek(weekDate, reportingPeriods)
      : filterType === "month" ? reportingMonths(monthYear, monthIndex, 1, reportingPeriods)
      : filterType === "quarter" ? reportingMonths(quarterYear, (quarterValue-1)*3, 3, reportingPeriods)
      : filterType === "year" ? reportingMonths(yearValue, 0, 12, reportingPeriods)
      : filterType === "custom" && customDate ? {start:customDate,end:customDate}
      : null, today);
  const filteredRecords = useMemo(() => sortServiceRecords(records.filter(record =>
    (serviceFilter === "all" || record.serviceType === serviceFilter) &&
    (!activeRange || containsDate(activeRange,record.date))
  )), [records, serviceFilter, activeRange?.start, activeRange?.end]);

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

  const totalMoney = filteredRecords.reduce((sum, record) => sum + calculateTotalMoneyReceived(record), 0);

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

  const exportPeriod = formatReportingRange(activeRange);

  // Print a separate document so dashboard controls and pagination never enter the report.
  const exportPDF = async () => {
    const report = window.open("", "_blank");
    if (!report) {
      alert("Please allow pop-ups to export the service records report.");
      return;
    }
    const doc = report.document;
    const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]);
    const period = exportPeriod;
    const type = { all: "All services", sunday: "Sunday", midweek: "Midweek", special: "Special services / events" }[serviceFilter];
    const money = (value) => Number(value || 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const cells = (values) => values.map((value) => `<td>${escape(value)}</td>`).join("");
    const rows = filteredRecords.map((record) => `<tr>${cells([
      formatDate(record.date), serviceLabel(record),
      record.numberAdults ?? "—", record.numberChildren ?? "—",
      displayCollection(record, "offering"),
      ...columns.map(c => displayCollection(record, c.id)),
      record.totalAttendance ?? "—",
      money(calculateTotalMoneyReceived(record)),
    ])}</tr>`).join("");
    const totalRow = cells(["Total", "", totals.adults, totals.children, money(totals.offering), ...columns.map(c => money(filteredRecords.reduce((sum, r) => sum + (collectionValue(r, c.id) ?? 0), 0))), totals.attendance, money(totalMoney)]);
    const filename = exportTitle(workspace, "Service Records", period);
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(filename)}</title><style>
      @page { size: A4 landscape; margin: 12mm; }
      * { box-sizing: border-box; }
      body { font: 10pt Arial, sans-serif; color: #243b39; margin: 0; }
      header { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
      header img { width: 64px; height: 64px; object-fit: contain; }
      h1 { font-size: 17pt; margin: 0 0 5px; color: #28665e; } h2 { font-size: 13pt; margin: 0 0 5px; }
      p { margin: 4px 0; } table { width: 100%; border-collapse: collapse; font-size: 9pt; }
      th, td { padding: 8px 5px; border-bottom: 1px solid #d9e2df; text-align: right; overflow-wrap: anywhere; }
      th:first-child, th:nth-child(2), td:first-child, td:nth-child(2) { text-align: left; }
      th { background: #e4efeb; } tbody tr:nth-child(even) { background: #f6f8f7; }
      thead { display: table-header-group; } tr { break-inside: avoid; }
      tfoot { display: table-row-group; font-weight: bold; background: #e4efeb; }
      footer { margin-top: 16px; padding: 10px 12px; background: #f6f8f7; border-radius: 4px; font-size: 9pt; color: #526562; break-inside: avoid; }
      .report-meta { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .report-meta strong { color: #243b39; }
      .report-note { margin-top: 6px; }
      @media screen { body { padding: 24px; } }
      @media print { * { print-color-adjust: exact; -webkit-print-color-adjust: exact; } .print-controls { display: none; } }
    </style></head><body><div class="print-controls"><button id="print-report">Print / Save as PDF</button><p>Turn off browser headers and footers in the print dialog.</p></div><header><img id="parish-logo" alt="Parish logo" hidden><div><h1>${escape(workspace.organization?.name || "Parish")}</h1><h2>Service Records Report</h2><p>${escape(period)} · ${escape(type)} · Amounts in GHS</p></div></header><table><thead><tr>${historyHeaders(columns).map((label) => `<th>${escape(label)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody><tfoot><tr>${totalRow}</tr></tfoot></table><footer><div class="report-meta"><strong>${filteredRecords.length} service ${filteredRecords.length === 1 ? "record" : "records"}</strong><span>Generated on ${escape(now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }))}</span></div><p class="report-note">Attendance not recorded is shown as a dash (—). Totals reflect recorded attendance only.</p></footer></body></html>`);
    doc.close();
    doc.getElementById("print-report").onclick = () => report.print();
    const logo = doc.getElementById("parish-logo");
    // Wait for the inherited or parish logo before opening the print dialog.
    if (workspace.logoUrl) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 5000);
        logo.onload = () => { logo.hidden = false; clearTimeout(timer); resolve(); };
        logo.onerror = () => { clearTimeout(timer); resolve(); };
        logo.src = workspace.logoUrl;
      });
    }
    if (!report.closed) { report.focus(); report.print(); }
  };

  if (loading) {
    return (
      <div className="bg-card border border-border rounded-2xl py-12 text-center text-[15px] text-muted-foreground">
        Loading records...
      </div>
    );
  }

  if (!history) return <div className="p-5 text-sm">{historyError || 'Loading service history configuration…'} {historyError && <button className="underline" onClick={() => setHistoryAttempt(value => value + 1)}>Retry</button>}</div>;

  // Resolve the selected ID from the live parish subscription, not a stale copy.
  if (selectedRecordId) {
    const selected = records.find(record => record.id === selectedRecordId);
    return selected ? <ServiceRecordDetail key={selected.id} record={selected} workspace={workspace} label={serviceLabel(selected)} onBack={() => setSelectedRecordId(null)} /> : <div className="space-y-3"><p>Service record is no longer available.</p><button className="text-primary underline" onClick={() => setSelectedRecordId(null)}>Back to Service Records</button></div>;
  }

  return (
    <div className="min-w-0 space-y-7">
      {/* Use the full parish subscription, not filtered or paginated rows.
          The weekly report uses the same parish calendar and never writes data. */}
      {weeklyReportOpen && (
        <WeeklyCollectionsReport
          records={records}
          reportingPeriods={reportingPeriods}
          workspace={workspace}
          loadError={recordsError}
          onClose={() => setWeeklyReportOpen(false)}
        />
      )}
      {/* Page heading and primary action */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-primary">Parish administration</p>
          <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground">
            Service Records
          </h2>

          <p className="mt-2 text-[15px] sm:text-base text-muted-foreground leading-relaxed">
            Complete history of all Sunday and
            mid-week services
          </p>
        </div>

        
        <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setWeeklyReportOpen(true)} disabled={!!recordsError} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card text-foreground text-sm font-medium hover:bg-secondary disabled:opacity-50">
          <CalendarDays size={16} /> Weekly report
        </button>
        <button type="button" onClick={exportPDF} disabled={!!recordsError || !filteredRecords.length} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border bg-card text-foreground text-sm font-medium hover:bg-secondary disabled:opacity-50">
          <FileText size={16} /> Export PDF
        </button>
        <button
          disabled={!!recordsError || !filteredRecords.length}
          onClick={() =>
            exportRecordsToCSV(filteredRecords, exportFilename(workspace, "Service Records", exportPeriod), columns, serviceLabel)
          }
          className="
            inline-flex
            items-center
            justify-center
            gap-2
            px-4
            py-2.5
            rounded-xl
            bg-primary
            text-primary-foreground
            text-[14px]
            font-medium
            hover:bg-primary/90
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
      </div>

      {recordsError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{recordsError}</p>}

      {/* Date filters */}
      <div className="rounded-2xl border bg-card p-4 sm:p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"><CalendarDays size={16} className="text-primary" /> Reporting period</h3>
        <label className="flex items-center gap-2 mb-3 text-sm">Service type <select className="rounded-lg border border-border bg-card px-3 py-2" value={serviceFilter} onChange={e=>setServiceFilter(e.target.value)}><option value="all">All services</option><option value="sunday">Sunday</option><option value="midweek">Midweek</option><option value="special">Special services / events</option></select></label>
        <div className="flex flex-wrap items-center gap-2.5">
        <button
          aria-pressed={filterType === "all"}
          onClick={() => setFilterType("all")}
          className={`h-10 px-4 rounded-xl font-medium text-[14px] transition-colors ${
            filterType === "all"
              ? "bg-primary text-primary-foreground"
              : "bg-card border border-border text-foreground hover:bg-secondary"
          }`}
        >
          All Time
        </button>

        <button
          aria-pressed={filterType === "today"}
          onClick={() => setFilterType("today")}
          className={`h-10 px-4 rounded-xl font-medium text-[14px] transition-colors ${
            filterType === "today"
              ? "bg-primary text-primary-foreground"
              : "bg-card border border-border text-foreground hover:bg-secondary"
          }`}
        >
          Today
        </button>

        <div className={`flex items-center h-10 rounded-xl border overflow-hidden ${filterType === "week" ? "border-primary ring-2 ring-primary/15" : "border-border"}`}>
          <button type="button" onClick={()=>setFilterType("week")} className="h-full px-3 bg-secondary text-sm">Week</button>
          <input type="date" aria-label="Reporting week date" value={weekDate} max={today} onChange={e=>{if(e.target.value){setWeekDate(e.target.value);setFilterType("week");}}} className="h-full px-2 bg-card text-sm"/>
        </div>
        <div className={`flex items-center h-10 rounded-xl border overflow-hidden ${filterType === "year" ? "border-primary ring-2 ring-primary/15" : "border-border"}`}>
          <button type="button" onClick={()=>setFilterType("year")} className="h-full px-3 bg-secondary text-sm">Year</button>
          <select aria-label="Reporting year" value={yearValue} onChange={e=>{setYearValue(Number(e.target.value));setFilterType("year");}} className="h-full px-2 bg-card text-sm">{yearsWithData.map(y=><option key={y} value={y}>{y}</option>)}</select>
        </div>

        {/* Month filter */}
        <div
          className={`flex items-center h-10 rounded-xl border transition-all overflow-hidden ${
            filterType === "month"
              ? "border-primary bg-card ring-2 ring-primary/15"
              : "border-border bg-card hover:border-primary/50"
          }`}
        >
          <div className="flex items-center gap-2 px-3 text-[13px] text-muted-foreground border-r border-border h-full bg-secondary">
            <CalendarDays
              size={15}
              strokeWidth={1.8}
            />

            <button type="button" className="font-medium whitespace-nowrap" onClick={()=>setFilterType("month")}> Month </button>
          </div>

          <select
            aria-label="Month filter year"
            value={monthYear}
            onChange={handleMonthYearChange}
            className="h-full px-2.5 text-[13px] bg-card text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring border-r border-border"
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
            aria-label="Month"
            value={monthIndex}
            onChange={handleMonthChange}
            className="h-full px-2.5 text-[13px] bg-card text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
              ? "border-primary bg-card ring-2 ring-primary/15"
              : "border-border bg-card hover:border-primary/50"
          }`}
        >
          <div className="flex items-center gap-2 px-3 text-[13px] text-muted-foreground border-r border-border h-full bg-secondary">
            <CalendarDays
              size={15}
              strokeWidth={1.8}
            />

            <button type="button" className="font-medium whitespace-nowrap" onClick={()=>setFilterType("quarter")}> Quarter </button>
          </div>

          <select
            aria-label="Quarter filter year"
            value={quarterYear}
            onChange={
              handleQuarterYearChange
            }
            className="h-full px-2.5 text-[13px] bg-card text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring border-r border-border"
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
            aria-label="Quarter"
            value={quarterValue}
            onChange={handleQuarterChange}
            className="h-full px-2.5 text-[13px] bg-card text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
              ? "border-primary bg-card ring-2 ring-primary/15"
              : "border-border bg-card hover:border-primary/50"
          }`}
        >
          <div className="flex items-center gap-2 px-3 text-[13px] text-muted-foreground border-r border-border h-full bg-secondary">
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
            aria-label="Custom date"
            value={customDate}
            max={today}
            onChange={
              handleCustomDateChange
            }
            className="h-full px-3 pr-9 text-[13px] bg-card text-foreground outline-none w-[145px] sm:min-w-[180px]"
          />

          {customDate && (
            <button
              type="button"
              onClick={clearCustomDate}
              className="absolute right-1.5 inline-flex items-center justify-center w-6 h-6 rounded-md text-muted-foreground hover:bg-secondary hover:text-primary transition-colors"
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
            <span className="text-[13px] text-muted-foreground">
              <span className="font-medium text-foreground">
                {formatDateShort(
                  customDate
                )}
              </span>
            </span>
          )}
      </div>

      </div>

      {activeRange && <p className="text-sm text-muted-foreground">Reporting period: {exportPeriod}</p>}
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
              label: "Total received",
              value: formatMoney(totalMoney),
              tone: "bg-primary/10 text-primary",
            },
            {
              icon: (
                <Users
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Total attendance",
              value: totals.attendance.toLocaleString("en-GH"),
              tone: "bg-[#F5EBD5] text-[#805B20]",
            },
            {
              icon: (
                <BookOpen
                  size={18}
                  strokeWidth={1.8}
                />
              ),
              label: "Services recorded",
              tone: "bg-[#E8E5F2] text-[#6F6295]",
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
              label: "Average per service",
              value: formatMoney(avgPerService),
              tone: "bg-[#E3F0E7] text-[#287A53]",
            },
          ].map(
            ({ icon, label, value, tone }, index) => (
              <motion.div
                initial={{ opacity: reduceMotion ? 1 : 0, y: reduceMotion ? 0 : 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.35, delay: reduceMotion ? 0 : index * 0.06 }}
                key={label}
                className="bg-card rounded-2xl p-4 sm:p-5 border border-border"
              >
                
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-4 ${tone}`} >
                  {icon}
                </div>

                <p className="text-[11px] sm:text-[12px] font-medium uppercase tracking-[0.07em] text-muted-foreground">
                  {label}
                </p>

                <p className="break-words text-lg sm:text-2xl font-semibold tracking-tight text-foreground mt-1.5 tabular-nums">
                  {value}
                </p>
              </motion.div>
            )
          )}
        </div>
      )}

      <motion.div
        key={`${filterType}-${weekDate}-${yearValue}-${customDate}-${monthYear}-${monthIndex}-${quarterYear}-${quarterValue}-${currentPage}`}
        initial={{ opacity: reduceMotion ? 1 : 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.25 }}
        className="space-y-3"
      >
      {/* Desktop records table */}
      <div className="hidden md:block overflow-hidden bg-card rounded-2xl border border-border">
        <div className="flex items-center justify-between gap-3 p-5"><h3 className="font-semibold text-foreground">Service history</h3><span className="text-sm text-muted-foreground">{filteredRecords.length} records</span></div>
        <div className="overflow-x-auto">
        <table className="w-full">
          
          <thead>
            <tr className="bg-primary/10 border-y border-border">
              {historyHeaders(columns).map((label, i) => ({label, align: i < 2 ? "left" : "right", key: i})).map(
                ({ label, align, key }) => (
                  <th
                    key={key}
                    className={`px-6 py-4 text-[13px] font-semibold text-foreground whitespace-nowrap ${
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
                  colSpan={7 + columns.length}
                  className="px-6 py-16 text-center text-[14px] text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              paginatedRecords.map(
                (record) => {
                  const isSunday =
                    record.serviceType === "sunday";

                  return (
                    <tr
                      key={record.id}
                      onClick={() => setSelectedRecordId(record.id)}
                      className="cursor-pointer border-b last:border-b-0 border-border even:bg-secondary/20 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="px-6 py-4 text-foreground font-medium text-[14px] whitespace-nowrap">
                        <button type="button" className="text-left hover:underline focus-visible:underline" onClick={event => { event.stopPropagation(); setSelectedRecordId(record.id); }}>{formatDate(record.date)}</button>
                      </td>

                      <td className="px-6 py-4 text-[14px]">
                        
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium ${isSunday ? "bg-[#F5EBD5] text-[#805B20]" : "bg-[#E8E5F2] text-[#6F6295]"}`}>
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

                          {serviceLabel(record)}
                        </span>
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-foreground tabular-nums">
                        {record.numberAdults ?? "—"}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] text-foreground tabular-nums">
                        {record.numberChildren ?? "—"}
                      </td>

                      {['offering', ...columns.map(c => c.id)].map(id => <td key={id} className="px-6 py-4 text-right text-[14px] text-foreground tabular-nums">{displayCollection(record, id)}</td>)}

                      <td className="px-6 py-4 text-right text-[14px] font-medium text-foreground tabular-nums">
                        {record.totalAttendance ?? "—"}{record.attendanceStatus && <span className="block text-xs text-muted-foreground">{record.attendanceStatus}</span>}
                      </td>

                      <td className="px-6 py-4 text-right text-[14px] font-semibold text-primary tabular-nums">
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
      </div>

      {/* Mobile record cards */}
      <div className="md:hidden space-y-3">
        {paginatedRecords.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card px-5 py-12 text-center text-[14px] text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          paginatedRecords.map((record) => {
            const total =
              calculateTotalMoneyReceived(
                record
              );

            const isSunday =
              record.serviceType === "sunday";

            return (
              <div
                key={record.id}
                onClick={() => setSelectedRecordId(record.id)}
                className="cursor-pointer rounded-2xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-semibold text-foreground">
                    <button type="button" className="text-left hover:underline focus-visible:underline" onClick={event => { event.stopPropagation(); setSelectedRecordId(record.id); }}>{formatDateShort(record.date)}</button>
                  </p>

                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${isSunday ? "bg-[#F5EBD5] text-[#805B20]" : "bg-[#E8E5F2] text-[#6F6295]"}`}>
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

                    {serviceLabel(record)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                  {[['Adults', record.numberAdults ?? '—', 'adults'], ['Children', record.numberChildren ?? '—', 'children'], ['Offering', displayCollection(record, 'offering'), 'offering'], ...columns.map(c => [c.name, displayCollection(record, c.id), c.id])].map(
                    ([label, value, id]) => (
                      <div key={id}>
                        <p className="text-muted-foreground">
                          {label}
                        </p>

                        <p className="font-medium text-foreground tabular-nums mt-0.5">
                          {value}
                        </p>
                      </div>
                    )
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 pt-3 border-t border-border text-[13px]">
                  <span className="text-muted-foreground">
                    Attendance:{" "}
                    <span className="font-medium text-foreground">
                      {record.totalAttendance ?? "—"}{record.attendanceStatus && <span className="block text-xs text-muted-foreground">{record.attendanceStatus}</span>}
                    </span>
                  </span>

                  <span className="font-semibold text-primary tabular-nums whitespace-nowrap">
                    {total.toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      </motion.div>

      {/* Pagination */}
      {filteredRecords.length >
        ITEMS_PER_PAGE && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <p className="text-[14px] text-muted-foreground">
            Showing{" "}
            <span className="font-medium text-foreground">
              {(currentPage - 1) *
                ITEMS_PER_PAGE +
                1}
            </span>{" "}
            to{" "}
            <span className="font-medium text-foreground">
              {Math.min(
                currentPage *
                  ITEMS_PER_PAGE,
                filteredRecords.length
              )}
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
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground disabled:opacity-40 disabled:cursor-not-allowed hover:bg-secondary transition-colors"
            >
              <ChevronLeft
                size={14}
                strokeWidth={1.8}
              />
              Previous
            </button>

            <span className="text-[14px] text-foreground font-medium px-2">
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
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-border bg-card text-[14px] font-medium text-foreground disabled:opacity-40 disabled:cursor-not-allowed hover:bg-secondary transition-colors"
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
        <div className="rounded-2xl border border-border p-5 sm:p-6 bg-card">
          <h3 className="text-[19px] sm:text-[20px] font-semibold text-foreground mb-5">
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
                    className="border-l-2 border-primary pl-4 sm:pl-5 py-1"
                  >
                    <p className="text-[14px] font-semibold text-foreground mb-3">
                      {formatDate(
                        record.date
                      )}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      {record.additionalInformation.map(
                        (field, index) => (
                          <div key={index}>
                            <p className="text-[14px] font-medium text-foreground">
                              {field.name}
                            </p>

                            <p className="text-[13px] text-muted-foreground mt-0.5">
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
export default function RecordsTab() {
  return <ReportingPeriodsGate>{reportingPeriods => <RecordsTabContent reportingPeriods={reportingPeriods}/>}</ReportingPeriodsGate>;
}
