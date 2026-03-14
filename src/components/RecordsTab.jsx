import { useEffect, useState } from "react";
import {
  Download,
  Wallet,
  Users,
  BookOpen,
  TrendingUp,
  Sun,
  Moon,
} from "lucide-react";
import { serviceRecords } from "../Lib/data-service";

export default function RecordsTab() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("all");

  useEffect(() => {
    const loadRecords = async () => {
      try {
        const data = await serviceRecords.getAll();
        const sorted = data.sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
        );
        setRecords(sorted);
      } catch (error) {
        console.error("Error loading records:", error);
      } finally {
        setLoading(false);
      }
    };
    loadRecords();
  }, []);

  const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      weekday: "short",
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

  const getFilteredRecords = () => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return records.filter((record) => {
      const recordDate = new Date(record.date);
      const rd = new Date(recordDate.getFullYear(), recordDate.getMonth(), recordDate.getDate());
      switch (filterType) {
        case "today": return rd.getTime() === today.getTime();
        case "week": {
          const w = new Date(today); w.setDate(w.getDate() - 7);
          return rd >= w && rd <= today;
        }
        case "month": {
          const m = new Date(today); m.setMonth(m.getMonth() - 1);
          return rd >= m && rd <= today;
        }
        default: return true;
      }
    });
  };

  const filteredRecords = getFilteredRecords();

  const totals = filteredRecords.reduce(
    (acc, record) => ({
      offering:         acc.offering         + (record.offering || 0),
      childrenOffering: acc.childrenOffering + (record.childrenOffering || 0),
      contributions:    acc.contributions    + (record.contributions || 0),
      tithe:            acc.tithe            + (record.tithe || 0),
      children:         acc.children         + (record.numberChildren || 0),
      adults:           acc.adults           + (record.numberAdults || 0),
      attendance:       acc.attendance       + (record.totalAttendance || 0),
    }),
    { offering: 0, childrenOffering: 0, contributions: 0, tithe: 0, children: 0, adults: 0, attendance: 0 }
  );

  const totalMoney = totals.offering + totals.childrenOffering + totals.contributions + totals.tithe;
  const avgPerService = filteredRecords.length > 0 ? totalMoney / filteredRecords.length : 0;

  const filters = [
    { id: "all",   label: "All Time"    },
    { id: "today", label: "Today"       },
    { id: "week",  label: "Last 7 Days" },
    { id: "month", label: "Last 30 Days"},
  ];

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading records...
      </div>
    );
  }

  return (
    <div className="space-y-8 p-1">

      {/* ── Header ── */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Service Records</h2>
          <p className="text-muted-foreground mt-1">
            Complete history of all Sunday and mid-week services
          </p>
        </div>
        <button
          onClick={() => exportRecordsToCSV(filteredRecords)}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm transition-colors shadow-sm self-start"
        >
          <Download size={16} />
          Export to CSV
        </button>
      </div>

      {/* ── Filters ── */}
      <div className="flex gap-2 flex-wrap">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilterType(f.id)}
            className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
              filterType === f.id
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-muted text-foreground hover:bg-muted/80"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* ── Stat cards ── */}
      {filteredRecords.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            {
              icon: <Wallet size={18} />,
              label: "Total Money",
              value: totalMoney.toFixed(2),
              cls: "text-secondary",
            },
            {
              icon: <Users size={18} />,
              label: "Attendance",
              value: totals.attendance,
              cls: "text-primary",
            },
            {
              icon: <BookOpen size={18} />,
              label: "Services",
              value: filteredRecords.length,
              cls: "text-foreground",
            },
            {
              icon: <TrendingUp size={18} />,
              label: "Avg per Service",
              value: avgPerService.toFixed(2),
              cls: "text-accent",
            },
          ].map(({ icon, label, value, cls }) => (
            <div key={label} className="bg-card rounded-xl p-5 border border-border shadow-sm">
              <div className="flex items-center gap-2 text-muted-foreground mb-2">
                {icon}
                <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
              </div>
              <p className={`text-2xl font-bold ${cls}`}>{value}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── Table ── */}
      <div className="overflow-x-auto rounded-xl border border-border shadow-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-primary text-primary-foreground">
              {[
                { label: "Date",              align: "left"  },
                { label: "Service Type",      align: "left"  },
                { label: "Offering",          align: "right" },
                { label: "Children Offering", align: "right" },
                { label: "Contributions",     align: "right" },
                { label: "Tithe",             align: "right" },
                { label: "Children",          align: "right" },
                { label: "Adults",            align: "right" },
                { label: "Total Attendance",  align: "right" },
                { label: "Total Money",       align: "right" },
              ].map(({ label, align }) => (
                <th
                  key={label}
                  className={`px-6 py-4 font-semibold text-sm text-${align} whitespace-nowrap`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-6 py-16 text-center text-muted-foreground text-sm">
                  {records.length === 0
                    ? "No service records yet."
                    : "No records match the selected filter."}
                </td>
              </tr>
            ) : (
              filteredRecords.map((record, idx) => (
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
                    {record.serviceType === "sunday" ? (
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
                    {record.offering.toFixed(2)}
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
                    {record.numberChildren}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground tabular-nums">
                    {record.numberAdults}
                  </td>
                  <td className="px-6 py-4 text-right text-sm font-medium text-foreground tabular-nums">
                    {record.totalAttendance}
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

      {/* ── Custom fields ── */}
      {records.some((r) => r.customFields && r.customFields.length > 0) && (
        <div className="rounded-xl border border-border p-6 bg-card shadow-sm">
          <h3 className="text-xl font-bold text-foreground mb-6">Custom Entries</h3>
          <div className="space-y-6">
            {records.map(
              (record) =>
                record.customFields &&
                record.customFields.length > 0 && (
                  <div key={record.id} className="border-l-4 border-secondary pl-6 py-2">
                    <p className="text-sm font-semibold text-foreground mb-3">
                      {formatDate(record.date)}
                    </p>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      {record.customFields.map((field, idx) => (
                        <div key={idx}>
                          <p className="font-medium text-foreground">{field.name}</p>
                          <p className="text-muted-foreground text-xs mt-1">{field.value}</p>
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