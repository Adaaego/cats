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
  /*
   * Member data is initially populated from the service cache so the
   * page can display previously loaded data immediately while the
   * realtime subscription refreshes in the background.
   */
  const [members, setMembers] = useState(() =>
    memberService.getCached()
  );

  const [loading, setLoading] = useState(
    () => !memberService.hasLoaded()
  );

  const [showForm, setShowForm] = useState(false);

  const [formData, setFormData] = useState({
    fullName: "",
    phoneNumber: "",
    status: "active",
  });

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  /*
   * Subscribe to the member directory so additions, deletions and
   * status changes are reflected without requiring a page refresh.
   */
  useEffect(() => {
    const unsubscribe = memberService.subscribe(
      (list) => {
        setMembers(list);
        setLoading(false);
      },
      (error) => {
        console.error(
          "Error loading members:",
          error
        );

        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  /*
   * Add a member through the member service.
   *
   * The form is reset only after the save succeeds so user input is
   * preserved if an error occurs.
   */
  const handleAddMember = async (e) => {
    e.preventDefault();

    if (
      !formData.fullName.trim() ||
      !formData.phoneNumber.trim()
    ) {
      return;
    }

    setIsSubmitting(true);

    try {
      await memberService.add(formData);

      setFormData({
        fullName: "",
        phoneNumber: "",
        status: "active",
      });

      setShowForm(false);
    } catch (error) {
      console.error(
        "Error adding member:",
        error
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  /*
   * Status is intentionally toggled from the directory itself so
   * administrators can quickly activate or deactivate members without
   * needing a separate edit screen.
   */
  const handleToggleStatus = async (
    id,
    currentStatus
  ) => {
    try {
      await memberService.updateStatus(
        id,
        currentStatus === "active"
          ? "inactive"
          : "active"
      );
    } catch (error) {
      console.error(
        "Error updating status:",
        error
      );
    }
  };

  const handleCallMember = (phone) => {
    window.location.href = `tel:${phone}`;
  };

  const handleDeleteMember = async (id) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this member?"
    );

    if (!confirmed) return;

    try {
      await memberService.delete(id);
    } catch (error) {
      console.error(
        "Error deleting member:",
        error
      );
    }
  };

  /*
   * Active and inactive totals are derived from the member list
   * instead of being stored independently, preventing count mismatch.
   */
  const activeCount = useMemo(
    () =>
      members.filter(
        (member) =>
          member.status !== "inactive"
      ).length,
    [members]
  );

  const inactiveCount =
    members.length - activeCount;

  return (
    <div className="space-y-7">
      {/* Page heading and actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.02em] text-[#1F1F1F]">
            Church Members
          </h2>

          <p className="mt-2 text-[15px] sm:text-base text-[#6F6F6F] leading-relaxed">
            Manage your congregation directory
          </p>

          {/*
           * Counts are kept visually quiet because they are supporting
           * information rather than the primary purpose of the page.
           *
           * Green remains on "active" because it communicates status.
           */}
          <div className="flex items-center gap-3 mt-2.5 text-[13px] flex-wrap">
            <span className="text-[#777777]">
              {members.length}{" "}
              {members.length === 1
                ? "member"
                : "members"}{" "}
              total
            </span>

            <span className="text-[#367A52] font-medium">
              {activeCount} active
            </span>

            {inactiveCount > 0 && (
              <span className="text-[#888888]">
                {inactiveCount} inactive
              </span>
            )}
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          {/*
           * Export is a secondary action, so it uses a white button.
           * Add Member remains the primary dark action.
           */}
          <button
            onClick={() =>
              exportMembersToCSV(members)
            }
            className="
              inline-flex
              items-center
              justify-center
              gap-2
              px-4
              py-2.5
              bg-white
              border
              border-[#DADADA]
              text-[#333333]
              rounded-xl
              font-medium
              text-[14px]
              hover:bg-[#F6F6F6]
              transition-colors
            "
          >
            <Download
              size={15}
              strokeWidth={1.8}
            />

            <span className="hidden sm:inline">
              Export CSV
            </span>

            <span className="sm:hidden">
              Export
            </span>
          </button>

          <button
            onClick={() =>
              setShowForm(
                (previous) => !previous
              )
            }
            className="
              inline-flex
              items-center
              justify-center
              gap-2
              px-4
              py-2.5
              bg-[#1F1F1F]
              text-white
              rounded-xl
              font-medium
              text-[14px]
              hover:bg-black
              transition-colors
            "
          >
            {showForm ? (
              <>
                <X
                  size={15}
                  strokeWidth={1.8}
                />

                Cancel
              </>
            ) : (
              <>
                <UserPlus
                  size={15}
                  strokeWidth={1.8}
                />

                Add Member
              </>
            )}
          </button>
        </div>
      </div>

      {/* Add member form */}
      <div
        className={`grid transition-all duration-300 ease-out ${
          showForm
            ? "grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div
            className={`w-full sm:max-w-lg bg-white rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] transition-all duration-300 ease-out ${
              showForm
                ? "translate-y-0 opacity-100"
                : "-translate-y-2 opacity-0 pointer-events-none"
            }`}
          >
            <div className="mb-6">
              <h3 className="text-[18px] font-semibold text-[#1F1F1F]">
                Add Member
              </h3>

              <p className="text-[14px] text-[#777777] mt-1">
                Add a person to the church member directory.
              </p>
            </div>

            <form
              onSubmit={handleAddMember}
              className="space-y-5"
            >
              <div>
                <label className="block text-[14px] font-medium text-[#2A2A2A] mb-2">
                  Full Name
                </label>

                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(e) =>
                    setFormData(
                      (previous) => ({
                        ...previous,
                        fullName:
                          e.target.value,
                      })
                    )
                  }
                  placeholder="Enter full name"
                  required
                  disabled={isSubmitting}
                  className="
                    w-full
                    px-4
                    py-3
                    rounded-xl
                    border
                    border-[#DEDEDE]
                    bg-[#F6F6F6]
                    text-[15px]
                    text-[#1F1F1F]
                    placeholder:text-[#A0A0A0]
                    outline-none
                    transition
                    focus:bg-white
                    focus:border-[#AFAFAF]
                    focus:ring-2
                    focus:ring-black/5
                    disabled:opacity-60
                  "
                />
              </div>

              <div>
                <label className="block text-[14px] font-medium text-[#2A2A2A] mb-2">
                  Phone Number
                </label>

                <input
                  type="tel"
                  value={
                    formData.phoneNumber
                  }
                  onChange={(e) =>
                    setFormData(
                      (previous) => ({
                        ...previous,
                        phoneNumber:
                          e.target.value,
                      })
                    )
                  }
                  placeholder="Enter phone number"
                  required
                  disabled={isSubmitting}
                  className="
                    w-full
                    px-4
                    py-3
                    rounded-xl
                    border
                    border-[#DEDEDE]
                    bg-[#F6F6F6]
                    text-[15px]
                    text-[#1F1F1F]
                    placeholder:text-[#A0A0A0]
                    outline-none
                    transition
                    focus:bg-white
                    focus:border-[#AFAFAF]
                    focus:ring-2
                    focus:ring-black/5
                    disabled:opacity-60
                  "
                />
              </div>

              <div>
                <label className="block text-[14px] font-medium text-[#2A2A2A] mb-2">
                  Status
                </label>

                <select
                  value={formData.status}
                  onChange={(e) =>
                    setFormData(
                      (previous) => ({
                        ...previous,
                        status:
                          e.target.value,
                      })
                    )
                  }
                  disabled={isSubmitting}
                  className="
                    w-full
                    px-4
                    py-3
                    rounded-xl
                    border
                    border-[#DEDEDE]
                    bg-[#F6F6F6]
                    text-[15px]
                    text-[#1F1F1F]
                    outline-none
                    transition
                    focus:bg-white
                    focus:border-[#AFAFAF]
                    focus:ring-2
                    focus:ring-black/5
                    disabled:opacity-60
                  "
                >
                  <option value="active">
                    Active
                  </option>

                  <option value="inactive">
                    Inactive
                  </option>
                </select>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="
                    w-full
                    sm:w-auto
                    px-5
                    py-2.5
                    bg-[#1F1F1F]
                    text-white
                    rounded-xl
                    font-medium
                    text-[14px]
                    hover:bg-black
                    transition-colors
                    disabled:opacity-50
                    disabled:cursor-not-allowed
                  "
                >
                  {isSubmitting
                    ? "Saving Member..."
                    : "Save Member"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Members table — desktop */}
      <div className="hidden sm:block bg-white rounded-2xl border border-[#DDDDDD] overflow-hidden">
        <table className="w-full">
          {/*
           * The header follows the same treatment used elsewhere in the
           * dashboard: light gray background, visible border and dark text.
           *
           * This is easier to scan than the previous dark filled header
           * and keeps the overall interface calm.
           */}
          <thead>
            <tr className="bg-[#EFEFEF] border-y border-[#DEDEDE]">
              <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                Full Name
              </th>

              <th className="px-6 py-4 text-left text-[13px] font-semibold text-[#444444]">
                Phone Number
              </th>

              <th className="px-6 py-4 text-center text-[13px] font-semibold text-[#444444]">
                Status
              </th>

              <th className="px-6 py-4 text-center text-[13px] font-semibold text-[#444444]">
                Actions
              </th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              [...Array(4)].map(
                (_, index) => (
                  <tr
                    key={index}
                    className="border-b last:border-b-0 border-[#EEEEEE]"
                  >
                    <td className="px-6 py-4">
                      <div className="h-4 w-40 animate-pulse rounded bg-[#EEEEEE]" />
                    </td>

                    <td className="px-6 py-4">
                      <div className="h-4 w-32 animate-pulse rounded bg-[#EEEEEE]" />
                    </td>

                    <td className="px-6 py-4 text-center">
                      <div className="mx-auto h-7 w-20 animate-pulse rounded-full bg-[#EEEEEE]" />
                    </td>

                    <td className="px-6 py-4">
                      <div className="mx-auto flex w-fit gap-2">
                        <div className="h-9 w-20 animate-pulse rounded-lg bg-[#EEEEEE]" />

                        <div className="h-9 w-24 animate-pulse rounded-lg bg-[#EEEEEE]" />
                      </div>
                    </td>
                  </tr>
                )
              )
            ) : members.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-6 py-16 text-center text-[14px] text-[#777777]"
                >
                  No members added yet.
                  Click "Add Member" to
                  register someone.
                </td>
              </tr>
            ) : (
              members.map((member) => (
                <tr
                  key={member.id}
                  className="border-b last:border-b-0 border-[#EEEEEE] hover:bg-[#FAFAFA] transition-colors"
                >
                  <td className="px-6 py-4 text-[#2A2A2A] font-medium text-[14px]">
                    {member.fullName}
                  </td>

                  <td className="px-6 py-4 text-[#555555] text-[14px]">
                    {member.phoneNumber}
                  </td>

                  <td className="px-6 py-4 text-center">
                    {/*
                     * Green is retained only for active status because it
                     * communicates a meaningful state. Inactive stays neutral.
                     */}
                    <button
                      onClick={() =>
                        handleToggleStatus(
                          member.id,
                          member.status ||
                            "active"
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors ${
                        member.status ===
                        "inactive"
                          ? "bg-[#F1F1F1] text-[#666666] hover:bg-[#E8E8E8]"
                          : "bg-[#EEF7F1] text-[#367A52] hover:bg-[#E3F1E7]"
                      }`}
                    >
                      {member.status ===
                      "inactive" ? (
                        <>
                          <UserX
                            size={11}
                            strokeWidth={1.8}
                          />

                          Inactive
                        </>
                      ) : (
                        <>
                          <UserCheck
                            size={11}
                            strokeWidth={1.8}
                          />

                          Active
                        </>
                      )}
                    </button>
                  </td>

                  <td className="px-6 py-4 text-center">
                    <div className="flex gap-2 justify-center">
                      {/*
                       * Call is kept neutral rather than blue.
                       * Remove uses muted red because it is destructive.
                       */}
                      <button
                        onClick={() =>
                          handleCallMember(
                            member.phoneNumber
                          )
                        }
                        className="
                          inline-flex
                          items-center
                          gap-1.5
                          px-3
                          py-2
                          text-[13px]
                          font-medium
                          text-[#444444]
                          bg-white
                          border
                          border-[#DADADA]
                          rounded-lg
                          hover:bg-[#F6F6F6]
                          transition-colors
                        "
                      >
                        <Phone
                          size={13}
                          strokeWidth={1.8}
                        />

                        Call
                      </button>

                      <button
                        onClick={() =>
                          handleDeleteMember(
                            member.id
                          )
                        }
                        className="
                          inline-flex
                          items-center
                          gap-1.5
                          px-3
                          py-2
                          text-[13px]
                          font-medium
                          text-[#A34444]
                          bg-white
                          border
                          border-[#E5D4D4]
                          rounded-lg
                          hover:bg-[#FBEEEE]
                          transition-colors
                        "
                      >
                        <Trash2
                          size={13}
                          strokeWidth={1.8}
                        />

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

      {/* Members list — mobile */}
      <div className="sm:hidden space-y-3">
        {loading ? (
          [...Array(4)].map(
            (_, index) => (
              <div
                key={index}
                className="rounded-2xl border border-[#E5E5E5] bg-white p-5 space-y-3"
              >
                <div className="h-4 w-40 animate-pulse rounded bg-[#EEEEEE]" />

                <div className="h-3.5 w-28 animate-pulse rounded bg-[#EEEEEE]" />
              </div>
            )
          )
        ) : members.length === 0 ? (
          <div className="rounded-2xl border border-[#E5E5E5] bg-white px-5 py-12 text-center text-[14px] text-[#777777]">
            No members added yet.
            Click "Add Member" to
            register someone.
          </div>
        ) : (
          members.map((member) => (
            <div
              key={member.id}
              className="rounded-2xl border border-[#E5E5E5] bg-white p-5 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#1F1F1F] text-[15px]">
                    {member.fullName}
                  </p>

                  <p className="text-[13px] text-[#777777] mt-1">
                    {member.phoneNumber}
                  </p>
                </div>

                <button
                  onClick={() =>
                    handleToggleStatus(
                      member.id,
                      member.status ||
                        "active"
                    )
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors shrink-0 ${
                    member.status ===
                    "inactive"
                      ? "bg-[#F1F1F1] text-[#666666]"
                      : "bg-[#EEF7F1] text-[#367A52]"
                  }`}
                >
                  {member.status ===
                  "inactive" ? (
                    <>
                      <UserX
                        size={10}
                        strokeWidth={1.8}
                      />

                      Inactive
                    </>
                  ) : (
                    <>
                      <UserCheck
                        size={10}
                        strokeWidth={1.8}
                      />

                      Active
                    </>
                  )}
                </button>
              </div>

              <div className="flex gap-2 pt-3 border-t border-[#EEEEEE]">
                <button
                  onClick={() =>
                    handleCallMember(
                      member.phoneNumber
                    )
                  }
                  className="
                    flex-1
                    inline-flex
                    items-center
                    justify-center
                    gap-1.5
                    px-3
                    py-2.5
                    text-[13px]
                    font-medium
                    text-[#444444]
                    bg-white
                    border
                    border-[#DADADA]
                    rounded-xl
                    hover:bg-[#F6F6F6]
                    transition-colors
                  "
                >
                  <Phone
                    size={13}
                    strokeWidth={1.8}
                  />

                  Call
                </button>

                <button
                  onClick={() =>
                    handleDeleteMember(
                      member.id
                    )
                  }
                  className="
                    flex-1
                    inline-flex
                    items-center
                    justify-center
                    gap-1.5
                    px-3
                    py-2.5
                    text-[13px]
                    font-medium
                    text-[#A34444]
                    bg-white
                    border
                    border-[#E5D4D4]
                    rounded-xl
                    hover:bg-[#FBEEEE]
                    transition-colors
                  "
                >
                  <Trash2
                    size={13}
                    strokeWidth={1.8}
                  />

                  Remove
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}