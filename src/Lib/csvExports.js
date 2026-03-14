export function downloadCSV(data, filename) {
    const blob = new Blob([data], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
  
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = "hidden";
  
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  
    URL.revokeObjectURL(url);
  }
  
  export function exportRecordsToCSV(
    records,
    filename = "service-records.csv"
  ) {
    if (!records || records.length === 0) {
      alert("No records to export");
      return;
    }
  
    const headers = [
      "Date",
      "Service Type",
      "Offering",
      "Children's Offering",
      "Contributions",
      "Tithe",
      "Children",
      "Adults",
      "Total Attendance",
      "Total Money",
    ];
  
    const rows = records.map((record) => [
      new Date(record.date).toLocaleDateString("en-US"),
      record.serviceType === "sunday" ? "Sunday" : "Midweek",
      record.offering || 0,
      record.childrenOffering || 0,
      record.contributions || 0,
      record.tithe || 0,
      record.numberChildren || 0,
      record.numberAdults || 0,
      record.totalAttendance ||
        (record.numberAdults || 0) + (record.numberChildren || 0),
      (record.offering || 0) +
        (record.childrenOffering || 0) +
        (record.contributions || 0) +
        (record.tithe || 0),
    ]);
  
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
  
    downloadCSV(csvContent, filename);
  }
  
  export function exportMembersToCSV(members, filename = "church-members.csv") {
    if (!members || members.length === 0) {
      alert("No members to export");
      return;
    }
  
    const headers = ["Full Name", "Phone Number", "Status"];
  
    const rows = members.map((member) => [
      member.fullName || "",
      member.phoneNumber || "",
      member.status || "active",
    ]);
  
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
  
    downloadCSV(csvContent, filename);
  }
  
  export function exportAttendanceToCSV(
    members,
    attendance,
    weekDates,
    filename = "weekly-attendance.csv"
  ) {
    if (!members || members.length === 0) {
      alert("No attendance data to export");
      return;
    }
  
    const dayNames = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];
  
    const headers = [
      "Member Name",
      ...dayNames.map(
        (day, idx) => `${day} (${new Date(weekDates[idx]).getDate()})`
      ),
    ];
  
    const rows = members.map((member) => [
      member.fullName || "",
      ...weekDates.map((date) =>
        attendance?.[date]?.[member.id] ? "Present" : "Absent"
      ),
    ]);
  
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
  
    downloadCSV(csvContent, filename);
  }