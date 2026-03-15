import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Users,
  UserCheck,
  UserX,
  Save,
  CheckCircle2,
  CalendarCheck,
} from "lucide-react";
import { members as memberService } from "../Lib/memberService";
import { submitAttendanceRecord } from "../Lib/Upload";

export default function AttendancePage() {
  const [members, setMembers] = useState(() => memberService.getCached?.() || []);
  const [loading, setLoading] = useState(
    () => !(memberService.hasLoaded?.() ?? false)
  );
  const [presentMemberIds, setPresentMemberIds] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isClosingAttendance, setIsClosingAttendance] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    const unsubscribe = memberService.subscribe(
      (list) => {
        const activeMembers = list.filter((member) => member.status !== "inactive");
        setMembers(activeMembers);
        setLoading(false);
      },
      (error) => {
        console.error("Error loading members for attendance:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const filteredMembers = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    if (!query) return members;

    return members.filter((member) => {
      const name = member.fullName?.toLowerCase() || "";
      const phone = member.phoneNumber?.toLowerCase() || "";
      return name.includes(query) || phone.includes(query);
    });
  }, [members, searchTerm]);

  const presentMembers = useMemo(() => {
    return members.filter((member) => presentMemberIds.includes(member.id));
  }, [members, presentMemberIds]);

  const absentCount = members.length - presentMembers.length;

  const togglePresentMember = (memberId) => {
    setSuccessMessage("");

    setPresentMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  };

  const handleCloseAttendance = async () => {
    if (members.length === 0) return;

    setIsClosingAttendance(true);
    setSuccessMessage("");

    try {
      await submitAttendanceRecord({
        members,
        presentMemberIds,
      });

      setSuccessMessage(
        `Attendance closed successfully. ${presentMembers.length} member${
          presentMembers.length !== 1 ? "s" : ""
        } marked present and ${absentCount} marked absent.`
      );

      setPresentMemberIds([]);
    } catch (error) {
      console.error("Error closing attendance:", error);
    } finally {
      setIsClosingAttendance(false);
    }
  };

  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="space-y-8 p-1">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Attendance</h2>
          <p className="text-muted-foreground mt-1">
            Tap member names as they arrive, then close attendance at the end of the service
          </p>
          <div className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarCheck size={15} />
            {todayLabel}
          </div>
        </div>

        <button
          onClick={handleCloseAttendance}
          disabled={isClosingAttendance || members.length === 0}
          className="inline-flex items-center gap-2 px-5 h-11 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold text-sm transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed self-start"
        >
          <Save size={16} />
          {isClosingAttendance ? "Closing Attendance..." : "Close Attendance"}
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          {
            icon: <Users size={18} />,
            label: "Total Members",
            value: members.length,
            cls: "text-foreground",
          },
          {
            icon: <UserCheck size={18} />,
            label: "Present Members",
            value: presentMembers.length,
            cls: "text-emerald-600",
          },
          {
            icon: <UserX size={18} />,
            label: "Absent Members",
            value: absentCount,
            cls: "text-rose-600",
          },
          {
            icon: <CheckCircle2 size={18} />,
            label: "Attendance Open",
            value: "Live",
            cls: "text-primary text-base",
          },
        ].map(({ icon, label, value, cls }) => (
          <div
            key={label}
            className="bg-card rounded-xl p-5 border border-border shadow-sm"
          >
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
              {icon}
              <p className="text-xs font-semibold uppercase tracking-wide">
                {label}
              </p>
            </div>
            <p className={`text-2xl font-bold ${cls}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-6">
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search member by name or phone number"
              className="w-full h-11 pl-10 pr-4 rounded-lg border border-border bg-card text-foreground placeholder-muted-foreground outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
            />
          </div>

          <div className="rounded-xl border border-border overflow-hidden shadow-sm bg-card">
            <table className="w-full">
              <thead>
                <tr className="bg-primary text-primary-foreground">
                  <th className="px-6 py-4 text-left font-semibold text-sm">
                    Member Name
                  </th>
                  <th className="px-6 py-4 text-left font-semibold text-sm">
                    Phone Number
                  </th>
                  <th className="px-6 py-4 text-center font-semibold text-sm">
                    Status
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border">
                {loading ? (
                  [...Array(6)].map((_, idx) => (
                    <tr key={idx} className={idx % 2 !== 0 ? "bg-muted/20" : ""}>
                      <td className="px-6 py-4">
                        <div className="h-4 w-40 rounded animate-pulse bg-muted" />
                      </td>
                      <td className="px-6 py-4">
                        <div className="h-4 w-28 rounded animate-pulse bg-muted" />
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="mx-auto h-8 w-24 rounded-full animate-pulse bg-muted" />
                      </td>
                    </tr>
                  ))
                ) : filteredMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-6 py-16 text-center text-muted-foreground text-sm"
                    >
                      {members.length === 0
                        ? "No active members found. Add members first before taking attendance."
                        : "No members match your search."}
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member, idx) => {
                    const isPresent = presentMemberIds.includes(member.id);

                    return (
                      <tr
                        key={member.id}
                        onClick={() => togglePresentMember(member.id)}
                        className={`cursor-pointer transition-all hover:bg-muted/40 ${
                          idx % 2 !== 0 ? "bg-muted/20" : ""
                        } ${isPresent ? "bg-emerald-50/70" : ""}`}
                      >
                        <td className="px-6 py-4 text-foreground font-medium text-sm">
                          {member.fullName}
                        </td>

                        <td className="px-6 py-4 text-foreground text-sm">
                          {member.phoneNumber || "-"}
                        </td>

                        <td className="px-6 py-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full ${
                              isPresent
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-gray-100 text-gray-700"
                            }`}
                          >
                            {isPresent ? (
                              <>
                                <UserCheck size={11} /> Present
                              </>
                            ) : (
                              <>
                                <UserX size={11} /> Not Marked
                              </>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card shadow-sm p-5">
          <h3 className="text-xl font-bold text-foreground mb-1">
            Present Members
          </h3>
          <p className="text-sm text-muted-foreground mb-5">
            Members clicked during service will appear here
          </p>

          {presentMembers.length === 0 ? (
            <div className="text-sm text-muted-foreground border border-dashed border-border rounded-xl p-6 text-center">
              No members marked present yet.
            </div>
          ) : (
            <div className="space-y-3">
              {presentMembers.map((member) => (
                <button
                  key={member.id}
                  onClick={() => togglePresentMember(member.id)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left transition-colors hover:bg-emerald-100"
                >
                  <div>
                    <p className="font-semibold text-foreground text-sm">
                      {member.fullName}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {member.phoneNumber || "No phone number"}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <UserCheck size={12} />
                    Present
                  </span>
                </button>
              ))}
            </div>
          )}

          {successMessage && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
              {successMessage}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
