import { useEffect, useState } from "react";
import { serviceRecords } from "@/lib/dataService";
import { exportRecordsToCSV } from "@/lib/csvExport";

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
    const options = {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    };
    return date.toLocaleDateString("en-US", options);
  };

  const calculateTotalMoneyReceived = (record) => {
    return (
      (record.offering || 0) +
      (record.childrenOffering || 0) +
      (record.contributions || 0) +
      (record.tithe || 0)
    );
  };

  const getFilteredRecords = () => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    return records.filter((record) => {
      const recordDate = new Date(record.date);
      const recordDateNormalized = new Date(
        recordDate.getFullYear(),
        recordDate.getMonth(),
        recordDate.getDate()
      );

      switch (filterType) {
        case "today":
          return recordDateNormalized.getTime() === today.getTime();
        case "week": {
          const weekAgo = new Date(today);
          weekAgo.setDate(weekAgo.getDate() - 7);
          return recordDateNormalized >= weekAgo && recordDateNormalized <= today;
        }
        case "month": {
          const monthAgo = new Date(today);
          monthAgo.setMonth(monthAgo.getMonth() - 1);
          return (
            recordDateNormalized >= monthAgo && recordDateNormalized <= today
          );
        }
        default:
          return true;
      }
    });
  };

  const filteredRecords = getFilteredRecords();

  const calculateTotals = (recordsList) => {
    return recordsList.reduce(
      (acc, record) => ({
        offering: acc.offering + (record.offering || 0),
        childrenOffering:
          acc.childrenOffering + (record.childrenOffering || 0),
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
  };

  const totals = calculateTotals(filteredRecords);

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading records...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Service Records</h2>
          <p className="text-muted-foreground mt-2">
            Complete history of all Sunday and mid-week services
          </p>
        </div>
        <button
          onClick={() => exportRecordsToCSV(filteredRecords)}
          className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm transition-colors"
        >
          Export to CSV
        </button>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => setFilterType("all")}
          className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
            filterType === "all"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground hover:bg-muted/80"
          }`}
        >
          All Time
        </button>
        <button
          onClick={() => setFilterType("today")}
          className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
            filterType === "today"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground hover:bg-muted/80"
          }`}
        >
          Today
        </button>
        <button
          onClick={() => setFilterType("week")}
          className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
            filterType === "week"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground hover:bg-muted/80"
          }`}
        >
          Last 7 Days
        </button>
        <button
          onClick={() => setFilterType("month")}
          className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
            filterType === "month"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground hover:bg-muted/80"
          }`}
        >
          Last 30 Days
        </button>
      </div>

      {filteredRecords.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-card rounded-lg p-4 border border-border">
            <p className="text-xs font-semibold text-muted-foreground uppercase">
              Total Money
            </p>
            <p className="text-2xl font-bold text-secondary mt-1">
              {(
                totals.offering +
                totals.childrenOffering +
                totals.contributions +
                totals.tithe
              ).toFixed(2)}
            </p>
          </div>
          <div className="bg-card rounded-lg p-4 border border-border">
            <p className="text-xs font-semibold text-muted-foreground uppercase">
              Attendance
            </p>
            <p className="text-2xl font-bold text-primary mt-1">
              {totals.attendance}
            </p>
          </div>
          <div className="bg-card rounded-lg p-4 border border-border">
            <p className="text-xs font-semibold text-muted-foreground uppercase">
              Services
            </p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {filteredRecords.length}
            </p>
          </div>
          <div className="bg-card rounded-lg p-4 border border-border">
            <p className="text-xs font-semibold text-muted-foreground uppercase">
              Avg per Service
            </p>
            <p className="text-2xl font-bold text-accent mt-1">
              {filteredRecords.length > 0
                ? (
                    (totals.offering +
                      totals.childrenOffering +
                      totals.contributions +
                      totals.tithe) /
                    filteredRecords.length
                  ).toFixed(2)
                : "0.00"}
            </p>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full">
          <thead>
            <tr className="bg-primary text-primary-foreground border-b border-primary">
              <th className="px-6 py-4 text-left font-semibold text-sm">Date</th>
              <th className="px-6 py-4 text-left font-semibold text-sm">
                Service Type
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Offering
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Children Offering
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Contributions
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Tithe
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Children
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Adults
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Total Attendance
              </th>
              <th className="px-6 py-4 text-right font-semibold text-sm">
                Total Money
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredRecords.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-6 py-16 text-center text-muted-foreground text-sm"
                >
                  {records.length === 0
                    ? "No service records yet."
                    : "No records match the selected filter."}
                </td>
              </tr>
            ) : (
              filteredRecords.map((record) => (
                <tr
                  key={record.id}
                  className="border-b border-border hover:bg-muted/30 transition-colors"
                >
                  <td className="px-6 py-4 text-foreground font-medium text-sm">
                    {formatDate(record.date)}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    <span
                      className={`px-3 py-1 rounded-md text-xs font-medium ${
                        record.serviceType === "sunday"
                          ? "bg-secondary/20 text-secondary-foreground"
                          : "bg-accent/20 text-accent-foreground"
                      }`}
                    >
                      {record.serviceType === "sunday" ? "Sunday" : "Midweek"}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground">
                    {record.offering.toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground">
                    {(record.childrenOffering || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground">
                    {(record.contributions || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground">
                    {(record.tithe || 0).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground">
                    {record.numberChildren}
                  </td>
                  <td className="px-6 py-4 text-right text-sm text-foreground">
                    {record.numberAdults}
                  </td>
                  <td className="px-6 py-4 text-right text-sm font-medium text-foreground">
                    {record.totalAttendance}
                  </td>
                  <td className="px-6 py-4 text-right text-sm font-semibold text-secondary">
                    {calculateTotalMoneyReceived(record).toFixed(2)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {records.some((r) => r.customFields && r.customFields.length > 0) && (
        <div className="rounded-lg border border-border p-6 bg-card">
          <h3 className="text-xl font-bold text-foreground mb-6">
            Custom Entries
          </h3>
          <div className="space-y-6">
            {records.map(
              (record) =>
                record.customFields &&
                record.customFields.length > 0 && (
                  <div
                    key={record.id}
                    className="border-l-4 border-secondary pl-6 py-2"
                  >
                    <p className="text-sm font-semibold text-foreground mb-3">
                      {formatDate(record.date)}
                    </p>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      {record.customFields.map((field, idx) => (
                        <div key={idx}>
                          <p className="font-medium text-foreground">
                            {field.name}
                          </p>
                          <p className="text-muted-foreground text-xs mt-1">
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