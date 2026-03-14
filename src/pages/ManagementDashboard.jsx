import { useState } from "react";
import Sidebar from "../components/Sidebar";
import AttendanceTab from "../components/AttendanceTab";
import MembersTab from "../components/MembersTab";
import NewEntriesTab from "../components/NewEntriesTab";
import RecordsTab from "../components/RecordsTab";

export default function Dashboard() {
  const [activeTab, setActiveTab] = useState("entries");

  const renderContent = () => {
    switch (activeTab) {
      case "entries":
        return <NewEntriesTab />;
      case "records":
        return <RecordsTab />;
      case "members":
        return <MembersTab />;
      case "attendance":
        return <AttendanceTab />;
      default:
        return <NewEntriesTab />;
    }
  };

  return (
    <div className="flex h-screen bg-background">
      <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
      <main className="flex-1 overflow-auto">
        <div className="p-8">{renderContent()}</div>
      </main>
    </div>
  );
}