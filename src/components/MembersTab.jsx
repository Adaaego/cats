// Parish member directory: search and page the existing live list without changing import or access.
import { memberSexLabel, validMemberSex } from "../Lib/attendanceFields";
import { exportFilename } from "../Lib/exportNaming";
import { useOrganization } from "../firebase/organizationContext";
import { useEffect, useMemo, useState } from "react";

import {
  Download,
  UserPlus,
  Pencil,
  Users,
  X,
  Phone,
  Trash2,
  UserCheck,
  UserX,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { members as memberService } from "../Lib/memberService";
import MemberImport from "./MemberImport";
import { birthdayMonths, formatBirthday } from "../Lib/birthday";
import { exportMembersToCSV } from "../Lib/csvExports";

// Existing profiles without a recorded sex can be updated without guessing.
export function MemberSexPicker({ value, onChange, disabled, required = true }) {
  return <label className="block text-sm font-medium">Sex
    <select className="mt-2 w-full rounded-lg border border-input bg-background p-3 text-sm" required={required} disabled={disabled} value={value || ""} onChange={e => onChange(e.target.value)}>
      <option value="" disabled>{required ? "Select sex" : "Not recorded"}</option>
      <option value="male">Male</option>
      <option value="female">Female</option>
    </select>
  </label>;
}

// Separate selectors allow a birthday to be recorded without a birth year.
export function BirthdayPicker({ value, onChange, disabled }) {
  const [day, month, year = ""] = value ? value.split("-") : ["", "", ""];
  const currentYear = new Date().getFullYear();
  const maxDay = month ? new Date(Number(year) || 2000, Number(month), 0).getDate() : 31;
  const years = Array.from({ length: currentYear - 1899 }, (_, i) => currentYear - i);
  if (year && !years.includes(Number(year))) years.push(Number(year));
  const change = (nextDay, nextMonth, nextYear) => {
    const limit = nextMonth ? new Date(Number(nextYear) || 2000, Number(nextMonth), 0).getDate() : 31;
    // Clear an incompatible day rather than silently changing the birthday.
    if (Number(nextDay) > limit) nextDay = "";
    onChange(nextMonth ? `${nextDay}-${nextMonth}${nextYear ? `-${nextYear}` : ""}` : "");
  };
  const style = "w-full min-w-0 rounded-lg border border-input bg-background p-2 text-sm";
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="block text-sm font-medium mb-2">Birthdate (optional)</legend>
      <div className="grid grid-cols-[1.4fr_0.8fr_1fr] gap-2">
        <label className="min-w-0 text-xs">Month
          <select className={style} value={month} onChange={e => change(day, e.target.value, year)}>
            <option value="">Month</option>
            {birthdayMonths.map((name, i) => <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-xs">Day
          <select className={style} value={day} disabled={!month} required={!!month} onChange={e => change(e.target.value, month, year)}>
            <option value="">Day</option>
            {Array.from({ length: maxDay }, (_, i) => <option key={i} value={String(i + 1).padStart(2, "0")}>{i + 1}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-xs">Year (optional)
          <select className={style} value={year} disabled={!month} onChange={e => change(day, month, e.target.value)}>
            <option value="">Unknown</option>
            {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Leave the year blank if unknown.</p>
      {month && <button type="button" className="mt-1 text-xs text-primary" onClick={() => onChange("")}>Clear birthdate</button>}
    </fieldset>
  );
}

export default function MembersTab() {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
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

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;
  // Search the entire parish directory, not only the current page. Missing
  // phone numbers remain valid. Strip formatting from phone searches.
  const filteredMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const words = query.split(/\s+/).filter(Boolean);
    const digits = query.replace(/\D/g, "");
    return members.filter(member => {
      const name = String(member.fullName ?? "").toLowerCase();
      const phone = String(member.phoneNumber ?? "").replace(/\D/g, "");
      return words.every(word => name.includes(word)) ||
        (digits && /^[+\d\s().-]+$/.test(query) && phone.includes(digits));
    });
  }, [members, search]);
  const pages = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
  const currentPage = Math.min(page, pages);
  const first = (currentPage - 1) * pageSize;
  const visibleMembers = filteredMembers.slice(first, first + pageSize);
  const changeSearch = value => { setSearch(value); setPage(1); };
  const emptyMessage = members.length
    ? "No matching members. Try another name or phone number."
    : 'No members added yet. Click "Add Member" or import your register.';

  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);

  const [formData, setFormData] = useState({
    fullName: "",
    phoneNumber: "",
    sex: "",
    birthday: "",
    status: "active",
  });

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  /*
   * Subscribe to the member directory so additions, deletions and
   * status changes are reflected without requiring a page refresh.
   */
  useEffect(() => {
    const unsubscribe = memberService.subscribe(workspace, 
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
    if (!workspace.can(editingId ? "members.edit" : "members.create")) return;

    if (
      !formData.fullName.trim() ||
      (!editingId && !validMemberSex(formData.sex))
    ) {
      return;
    }

    setIsSubmitting(true);

    try {
      if (editingId) await memberService.update(workspace, editingId, formData);
      else await memberService.add(workspace, formData);
      setEditingId(null);

      setFormData({
        fullName: "",
        phoneNumber: "",
    sex: "",
    birthday: "",
        status: "active",
      });

      setShowForm(false);
    } catch (error) {
      console.error(
        "Error adding member:",
        error
      );
      window.alert(error.message);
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
    if (!workspace.can("members.edit")) return;
    try {
      await memberService.updateStatus(workspace, 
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

  const openEdit = (member) => {
    if (!workspace.can("members.edit") || isSubmitting) return;
    setEditingId(member.id);
    setFormData({fullName: member.fullName || "", phoneNumber: member.phoneNumber || "",
      birthday: member.birthday || "", sex: validMemberSex(member.sex) ? member.sex : "", status: member.status || "active"});
    setShowForm(true);
    requestAnimationFrame(() => document.getElementById("add-member-form")?.scrollIntoView({behavior: "smooth", block: "start"}));
  };

  const toggleForm = () => {
    if (isSubmitting) return;
    setEditingId(null);
    setFormData({fullName: "", phoneNumber: "", birthday: "", sex: "", status: "active"});
    setShowForm(!showForm);
  };

  const handleCallMember = (phone) => {
    if (phone?.trim()) window.location.href = `tel:${phone}`;
  };

  const handleDeleteMember = async (id) => {
    if (!workspace.can("members.delete")) return;
    const confirmed = window.confirm(
      "Are you sure you want to delete this member?"
    );

    if (!confirmed) return;

    try {
      await memberService.delete(workspace, id);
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
    <div className="animate-page-enter space-y-6 min-w-0">
      {/* Page heading and actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow mb-2 text-primary">Congregation management</p>
          <h2 className="page-heading">Church Members</h2>
          <p className="page-description mt-2">Manage your congregation directory.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <MemberImport workspace={workspace} disabled={loading || showForm || isSubmitting} />
          <button type="button" onClick={() => exportMembersToCSV(members, exportFilename(workspace, "Members Register", ""))} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary">
            <Download size={16} /> Export CSV
          </button>
          <button type="button" disabled={isSubmitting || (!showForm && !workspace.can("members.create"))} aria-expanded={showForm} aria-controls="add-member-form" onClick={toggleForm} className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
            {showForm ? <><X size={16} /> Cancel</> : <><UserPlus size={16} /> Add Member</>}
          </button>
        </div>
      </div>

      {/* Counts are derived from the live directory. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: "Total Members", value: members.length, Icon: Users, tone: "bg-secondary text-primary" },
          { label: "Active Members", value: activeCount, Icon: UserCheck, tone: "bg-success-soft text-success" },
          { label: "Inactive Members", value: inactiveCount, Icon: UserX, tone: "bg-muted text-muted-foreground" },
        ].map(({ label, value, Icon, tone }, index) => (
          <div key={label} style={{ "--delay": `${index * 60}ms` }} className="surface-card animate-card-enter flex items-center gap-4 p-4 sm:p-5">
            <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon size={20} aria-hidden="true" /></div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <p className="financial-value mt-1 text-2xl">{loading ? "—" : value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Add member form */}
      <div
        id="add-member-form"
        inert={!showForm}
        aria-hidden={!showForm}
        className={`grid transition-all duration-300 ease-out ${
          showForm
            ? "grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div
            className={`w-full sm:max-w-lg bg-card shadow-card rounded-2xl p-5 sm:p-6 border border-border transition-all duration-300 ease-out ${
              showForm
                ? "translate-y-0 opacity-100"
                : "-translate-y-2 opacity-0 pointer-events-none"
            }`}
          >
            <div className="mb-6">
              <h3 className="text-[18px] font-semibold text-foreground">
                {editingId ? "Edit Member" : "Add Member"}
              </h3>

              <p className="text-[14px] text-muted-foreground mt-1">
                {editingId ? "Update the member’s details." : "Add a person to the church member directory."}
              </p>
            </div>

            <form
              onSubmit={handleAddMember}
              className="space-y-5"
            >
              <div>
                <label className="block text-[14px] font-medium text-foreground mb-2" htmlFor="member-full-name">
                  Full Name
                </label>

                <input
                  id="member-full-name"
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
                    border-input
                    bg-background
                    text-[15px]
                    text-foreground
                    placeholder:text-muted-foreground/70
                    outline-none
                    transition
                    focus:bg-card
                    focus:border-ring
                    focus:ring-2
                    focus:ring-ring/20
                    disabled:opacity-60
                  "
                />
              </div>

              <div>
                <label className="block text-[14px] font-medium text-foreground mb-2" htmlFor="member-phone">
                  Phone Number (optional)
                </label>

                <input
                  id="member-phone"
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
                  disabled={isSubmitting}
                  className="
                    w-full
                    px-4
                    py-3
                    rounded-xl
                    border
                    border-input
                    bg-background
                    text-[15px]
                    text-foreground
                    placeholder:text-muted-foreground/70
                    outline-none
                    transition
                    focus:bg-card
                    focus:border-ring
                    focus:ring-2
                    focus:ring-ring/20
                    disabled:opacity-60
                  "
                />
              </div>

              <MemberSexPicker value={formData.sex} required={!editingId} disabled={isSubmitting} onChange={sex => setFormData(p => ({ ...p, sex }))} />
              <BirthdayPicker
                value={formData.birthday}
                disabled={isSubmitting}
                onChange={birthday => setFormData(p => ({ ...p, birthday }))}
              />
              <div>
                <label className="block text-[14px] font-medium text-foreground mb-2" htmlFor="member-status">
                  Status
                </label>

                <select
                  id="member-status"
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
                    border-input
                    bg-background
                    text-[15px]
                    text-foreground
                    outline-none
                    transition
                    focus:bg-card
                    focus:border-ring
                    focus:ring-2
                    focus:ring-ring/20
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
                    bg-primary
                    text-primary-foreground
                    rounded-xl
                    font-medium
                    text-[14px]
                    hover:bg-primary/90
                    transition-colors
                    disabled:opacity-50
                    disabled:cursor-not-allowed
                  "
                >
                  {isSubmitting
                    ? "Saving Member..."
                    : editingId ? "Save Changes" : "Save Member"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <h3 className="section-heading">Member Directory</h3>
          <p className="page-description" aria-live="polite">{loading ? "Loading members…" :
            filteredMembers.length ? `Showing ${first+1}–${first+visibleMembers.length} of ${filteredMembers.length.toLocaleString("en-GH")} ${search.trim() ? "matching" : ""} members` : emptyMessage}</p>
        </div>
        <label className="relative flex min-w-0 w-full md:max-w-sm items-center rounded-xl border border-input bg-card focus-within:ring-2 focus-within:ring-ring/20">
          <Search size={19} className="ml-3 shrink-0 text-muted-foreground" aria-hidden="true"/>
          <input type="text" aria-label="Search members by name or phone number"
            placeholder="Search by name or phone number" value={search}
            onChange={event => changeSearch(event.target.value)}
            className="w-full min-w-0 bg-transparent px-3 py-3 text-sm outline-none"/>
          {search && <button type="button" aria-label="Clear search" onClick={() => changeSearch("")}
            className="mr-1 rounded-lg p-3 text-muted-foreground hover:bg-secondary"><X size={17}/></button>}
        </label>
      </div>
      {/* Members table — desktop */}
      <div className="hidden sm:block surface-card overflow-x-auto">
        <table className="w-full min-w-[640px]">
          
          <thead>
            <tr className="bg-secondary border-y border-input">
              <th className="px-6 py-4 text-left text-[13px] font-semibold text-foreground">
                Full Name
              </th>

              <th className="px-6 py-4 text-left text-[13px] font-semibold text-foreground">
                Phone Number
              </th>

              <th className="px-6 py-4 text-center text-[13px] font-semibold text-foreground">
                Sex
              </th>
              <th className="px-6 py-4 text-center text-[13px] font-semibold text-foreground">
                Birthdate
              </th>
              <th className="px-6 py-4 text-center text-[13px] font-semibold text-foreground">
                Status
              </th>

              <th className="px-6 py-4 text-center text-[13px] font-semibold text-foreground">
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
                    className="border-b last:border-b-0 border-border"
                  >
                    <td className="px-6 py-4">
                      <div className="h-4 w-40 animate-pulse rounded bg-muted" />
                    </td>

                    <td className="px-6 py-4">
                      <div className="h-4 w-32 animate-pulse rounded bg-muted" />
                    </td>

                    <td className="px-6 py-4"><div className="h-4 w-16 animate-pulse rounded bg-muted" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-24 animate-pulse rounded bg-muted" /></td>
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
                )
              )
            ) : filteredMembers.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-6 py-16 text-center text-[14px] text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              visibleMembers.map((member) => (
                <tr
                  key={member.id}
                  className="border-b last:border-b-0 border-border hover:bg-secondary/40 transition-colors"
                >
                  <td className="px-6 py-4 text-foreground font-medium text-[14px]">
                    <span className="inline-flex items-center gap-3">
                      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-primary">
                        {String(member.fullName || "").trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase() || "?"}
                      </span>
                      <span>{member.fullName}</span>
                    </span>
                  </td>

                  <td className="px-6 py-4 text-muted-foreground text-[14px]">
                    {member.phoneNumber || "—"}
                  </td>

                  <td className="px-6 py-4 text-center text-sm text-muted-foreground">{memberSexLabel(member.sex)}</td>
                  <td className="px-6 py-4 text-center text-sm text-muted-foreground">{formatBirthday(member.birthday) || "—"}</td>
                  <td className="px-6 py-4 text-center">
                    {/*
                     * Green is retained only for active status because it
                     * communicates a meaningful state. Inactive stays neutral.
                     */}
                    <button
                      disabled={!workspace.can("members.edit")}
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
                          ? "bg-muted text-muted-foreground hover:bg-muted/70"
                          : "bg-success-soft text-success hover:bg-success/15"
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
                      {workspace.can("members.edit") && <button type="button" disabled={isSubmitting} onClick={() => openEdit(member)} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-primary hover:bg-secondary" aria-label={`Edit ${member.fullName}`}><Pencil size={14} /> Edit</button>}
                      
                      <button
                        disabled={!member.phoneNumber?.trim()} title={member.phoneNumber?.trim() ? "Call member" : "No phone number recorded"}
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
                          text-foreground
                          bg-card
                          border
                          border-border
                          rounded-lg
                          hover:bg-background
                          transition-colors
                         disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Phone
                          size={13}
                          strokeWidth={1.8}
                        />

                        Call
                      </button>

                      <button
                        disabled={!workspace.can("members.delete")}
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
                          text-destructive
                          bg-card
                          border
                          border-destructive/20
                          rounded-lg
                          hover:bg-destructive-soft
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
                className="rounded-2xl border border-border bg-card p-5 space-y-3"
              >
                <div className="h-4 w-40 animate-pulse rounded bg-muted" />

                <div className="h-3.5 w-28 animate-pulse rounded bg-muted" />
              </div>
            )
          )
        ) : filteredMembers.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card px-5 py-12 text-center text-[14px] text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          visibleMembers.map((member) => (
            <div
              key={member.id}
              className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-foreground text-[15px]">
                    <span className="inline-flex items-center gap-3">
                      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-primary">
                        {String(member.fullName || "").trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase() || "?"}
                      </span>
                      <span>{member.fullName}<span className="block text-xs text-muted-foreground">{memberSexLabel(member.sex)}{member.birthday ? ` · Birthdate: ${formatBirthday(member.birthday)}` : ""}</span></span>
                    </span>
                  </p>

                  <p className="text-[13px] text-muted-foreground mt-1">
                    {member.phoneNumber || "—"}
                  </p>
                </div>

                <button
                  disabled={!workspace.can("members.edit")}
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
                      ? "bg-muted text-muted-foreground"
                      : "bg-success-soft text-success"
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

              <div className="flex gap-2 pt-3 border-t border-border">
                      {workspace.can("members.edit") && <button type="button" disabled={isSubmitting} onClick={() => openEdit(member)} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-primary hover:bg-secondary" aria-label={`Edit ${member.fullName}`}><Pencil size={14} /> Edit</button>}
                <button
                  disabled={!member.phoneNumber?.trim()} title={member.phoneNumber?.trim() ? "Call member" : "No phone number recorded"}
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
                    text-foreground
                    bg-card
                    border
                    border-border
                    rounded-xl
                    hover:bg-background
                    transition-colors
                   disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Phone
                    size={13}
                    strokeWidth={1.8}
                  />

                  Call
                </button>

                <button
                  disabled={!workspace.can("members.delete")}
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
                    text-destructive
                    bg-destructive-soft
                    border
                    border-destructive/20
                    rounded-xl
                    hover:bg-destructive-soft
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
      {!loading && pages > 1 && <nav aria-label="Member directory pages" className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">Page {currentPage} of {pages}</span>
        <div className="flex gap-2">
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-4 py-2.5 text-sm disabled:opacity-40"><ChevronLeft size={17}/> Previous</button>
          <button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-4 py-2.5 text-sm disabled:opacity-40">Next <ChevronRight size={17}/></button>
        </div>
      </nav>}
    </div>
  );
}
