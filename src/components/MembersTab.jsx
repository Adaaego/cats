import { useEffect, useState } from "react";
import { members as memberService } from "../Lib/data-service";
import { exportMembersToCSV } from "../Lib/csvExports";

export default function MembersTab() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    fullName: "",
    phoneNumber: "",
    status: "active",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const loadMembers = async () => {
      try {
        const membersList = await memberService.getAll();
        const sorted = membersList.sort((a, b) =>
          a.fullName.localeCompare(b.fullName)
        );
        setMembers(sorted);
      } catch (error) {
        console.error("Error loading members:", error);
      } finally {
        setLoading(false);
      }
    };

    loadMembers();
  }, []);

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!formData.fullName.trim() || !formData.phoneNumber.trim()) return;

    setIsSubmitting(true);
    try {
      await memberService.add(formData);
      const updated = await memberService.getAll();
      const sorted = updated.sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      );
      setMembers(sorted);
      setFormData({ fullName: "", phoneNumber: "", status: "active" });
      setShowForm(false);
    } catch (error) {
      console.error("Error adding member:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (id, currentStatus) => {
    try {
      const newStatus = currentStatus === "active" ? "inactive" : "active";
      await memberService.updateStatus(id, newStatus);
      const updated = await memberService.getAll();
      const sorted = updated.sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      );
      setMembers(sorted);
    } catch (error) {
      console.error("Error updating member status:", error);
    }
  };

  const handleCallMember = (phoneNumber) => {
    window.location.href = `tel:${phoneNumber}`;
  };

  const handleDeleteMember = async (id) => {
    if (confirm("Are you sure you want to delete this member?")) {
      try {
        await memberService.delete(id);
        const updated = await memberService.getAll();
        const sorted = updated.sort((a, b) =>
          a.fullName.localeCompare(b.fullName)
        );
        setMembers(sorted);
      } catch (error) {
        console.error("Error deleting member:", error);
      }
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Church Members</h2>
          <p className="text-muted-foreground mt-2">
            Manage your congregation directory
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            {members.length} member{members.length !== 1 ? "s" : ""} registered
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => exportMembersToCSV(members)}
            className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold text-sm transition-colors"
          >
            Export to CSV
          </button>
          <button
            onClick={() => setShowForm(!showForm)}
            className="px-6 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold text-sm transition-colors"
          >
            {showForm ? "Cancel" : "Add Member"}
          </button>
        </div>
      </div>

      {showForm && (
        <div className="bg-card rounded-lg p-8 border-2 border-secondary shadow-sm">
          <h3 className="text-xl font-semibold text-foreground mb-6">
            Add New Member
          </h3>
          <form onSubmit={handleAddMember} className="space-y-5 max-w-md">
            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">
                Full Name
              </label>
              <input
                type="text"
                value={formData.fullName}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    fullName: e.target.value,
                  }))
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
                  setFormData((prev) => ({
                    ...prev,
                    phoneNumber: e.target.value,
                  }))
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
                  setFormData((prev) => ({
                    ...prev,
                    status: e.target.value,
                  }))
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
              {isSubmitting ? "Adding Member..." : "Add Member"}
            </button>
          </form>
        </div>
      )}

      {loading && (
        <div className="text-center py-12 text-muted-foreground text-sm">
          Loading members...
        </div>
      )}

      <div className="rounded-lg border border-border overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-primary text-primary-foreground border-b border-primary">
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
          <tbody>
            {members.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-6 py-16 text-center text-muted-foreground text-sm"
                >
                  No members added yet. Click "Add Member" to register someone.
                </td>
              </tr>
            ) : (
              members.map((member) => (
                <tr
                  key={member.id}
                  className="border-b border-border hover:bg-muted/20 transition-colors"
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
                      className={`px-3 py-1 text-xs font-semibold rounded-full transition-colors ${
                        member.status === "inactive"
                          ? "bg-gray-100 text-gray-700 hover:bg-gray-200"
                          : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                      }`}
                    >
                      {member.status === "inactive" ? "Inactive" : "Active"}
                    </button>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <div className="flex gap-2 justify-center">
                      <button
                        onClick={() => handleCallMember(member.phoneNumber)}
                        className="px-3 py-2 text-sm font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
                      >
                        Call
                      </button>
                      <button
                        onClick={() => handleDeleteMember(member.id)}
                        className="px-3 py-2 text-sm font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors"
                      >
                        Remove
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