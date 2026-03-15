import { useEffect, useMemo, useState } from "react";
import {
  Download,
  UserPlus,
  X,
  Phone,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";
import { members as memberService } from "../Lib/memberService";
import { exportMembersToCSV } from "../Lib/csvExports";

export default function MembersTab() {
  const [members, setMembers] = useState(() => memberService.getCached());
  const [loading, setLoading] = useState(() => !memberService.hasLoaded());
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    fullName: "",
    phoneNumber: "",
    status: "active",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const unsubscribe = memberService.subscribe(
      (list) => {
        setMembers(list);
        setLoading(false);
      },
      (error) => {
        console.error("Error loading members:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const handleAddMember = async (e) => {
    e.preventDefault();

    if (!formData.fullName.trim() || !formData.phoneNumber.trim()) return;

    setIsSubmitting(true);

    try {
      await memberService.add(formData);
      setFormData({ fullName: "", phoneNumber: "", status: "active" });
      setShowForm(false);
    } catch (err) {
      console.error("Error adding member:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (id, current) => {
    try {
      await memberService.updateStatus(
        id,
        current === "active" ? "inactive" : "active"
      );
    } catch (e) {
      console.error("Error updating status:", e);
    }
  };

  const handleCallMember = (phone) => {
    window.location.href = `tel:${phone}`;
  };

  const handleDeleteMember = async (id) => {
    if (!window.confirm("Are you sure you want to delete this member?")) return;

    try {
      await memberService.delete(id);
    } catch (e) {
      console.error("Error deleting member:", e);
    }
  };

  const activeCount = useMemo(
    () => members.filter((m) => m.status !== "inactive").length,
    [members]
  );

  const inactiveCount = members.length - activeCount;

  return (
    <div className="space-y-8 p-1">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Church Members</h2>
          <p className="text-muted-foreground mt-1">
            Manage your congregation directory
          </p>
          <div className="flex items-center gap-3 mt-2 text-sm">
            <span className="text-muted-foreground">
              {members.length} member{members.length !== 1 ? "s" : ""} total
            </span>
            <span className="text-emerald-600 font-medium">
              {activeCount} active
            </span>
            {inactiveCount > 0 && (
              <span className="text-muted-foreground">
                {inactiveCount} inactive
              </span>
            )}
          </div>
        </div>

        <div className="flex gap-3 flex-wrap self-start md:self-auto">
          <button
            onClick={() => exportMembersToCSV(members)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm transition-colors shadow-sm"
          >
            <Download size={15} /> Export CSV
          </button>

          <button
            onClick={() => setShowForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold text-sm transition-colors shadow-sm"
          >
            {showForm ? (
              <>
                <X size={15} /> Cancel
              </>
            ) : (
              <>
                <UserPlus size={15} /> Add Member
              </>
            )}
          </button>
        </div>
      </div>

      <div
        className={`grid transition-all duration-300 ease-out ${
          showForm ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div
            className={`max-w-md bg-card rounded-xl p-6 border-2 border-secondary shadow-sm transition-all duration-300 ease-out ${
              showForm
                ? "translate-y-0 scale-100"
                : "-translate-y-2 scale-[0.98] pointer-events-none"
            }`}
          >
            <h3 className="text-lg font-semibold text-foreground mb-5">
              Add Member
            </h3>

            <form onSubmit={handleAddMember} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-2">
                  Full Name
                </label>
                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, fullName: e.target.value }))
                  }
                  placeholder="Enter full name"
                  className="w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all"
                  required
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-foreground mb-2">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={formData.phoneNumber}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, phoneNumber: e.target.value }))
                  }
                  placeholder="Enter phone number"
                  className="w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all"
                  required
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-foreground mb-2">
                  Status
                </label>
                <select
                  value={formData.status}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, status: e.target.value }))
                  }
                  className="w-full px-4 py-3 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all"
                  disabled={isSubmitting}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full px-4 py-3 bg-secondary hover:bg-secondary/90 text-secondary-foreground rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? "Saving Member..." : "Save Member"}
              </button>
            </form>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border overflow-hidden shadow-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-primary text-primary-foreground">
              <th className="px-6 py-4 text-left font-semibold text-sm">
                Full Name
              </th>
              <th className="px-6 py-4 text-left font-semibold text-sm">
                Phone Number
              </th>
              <th className="px-6 py-4 text-center font-semibold text-sm">
                Status
              </th>
              <th className="px-6 py-4 text-center font-semibold text-sm">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {loading ? (
              [...Array(4)].map((_, idx) => (
                <tr key={idx} className={idx % 2 !== 0 ? "bg-muted/20" : ""}>
                  <td className="px-6 py-4">
                    <div className="h-4 w-40 animate-pulse rounded bg-muted" />
                  </td>
                  <td className="px-6 py-4">
                    <div className="h-4 w-32 animate-pulse rounded bg-muted" />
                  </td>
                  <td className="px-6 py-4 text-center">
                    <div className="mx-auto h-7 w-20 animate-pulse rounded-full bg-muted" />
                  </td>
                  <td className="px-6 py-4">
                    <div className="mx-auto flex w-fit gap-2">
                      <div className="h-9 w-20 animate-pulse rounded-lg bg-muted" />
                      <div className="h-9 w-24 animate-pulse rounded-lg bg-muted" />
                    </div>
                  </td>
                </tr>
              ))
            ) : members.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-6 py-16 text-center text-muted-foreground text-sm"
                >
                  No members added yet. Click "Add Member" to register someone.
                </td>
              </tr>
            ) : (
              members.map((member, idx) => (
                <tr
                  key={member.id}
                  className={`transition-colors hover:bg-muted/40 ${
                    idx % 2 !== 0 ? "bg-muted/20" : ""
                  }`}
                >
                  <td className="px-6 py-4 text-foreground font-medium text-sm">
                    {member.fullName}
                  </td>
                  <td className="px-6 py-4 text-foreground text-sm">
                    {member.phoneNumber}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <button
                      onClick={() =>
                        handleToggleStatus(member.id, member.status || "active")
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full transition-colors ${
                        member.status === "inactive"
                          ? "bg-gray-100 text-gray-700 hover:bg-gray-200"
                          : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                      }`}
                    >
                      {member.status === "inactive" ? (
                        <>
                          <UserX size={11} /> Inactive
                        </>
                      ) : (
                        <>
                          <UserCheck size={11} /> Active
                        </>
                      )}
                    </button>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <div className="flex gap-2 justify-center">
                      <button
                        onClick={() => handleCallMember(member.phoneNumber)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
                      >
                        <Phone size={13} /> Call
                      </button>

                      <button
                        onClick={() => handleDeleteMember(member.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors"
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
