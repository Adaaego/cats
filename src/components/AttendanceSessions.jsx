
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useOrganization } from "../firebase/organizationContext";
import { useAuth } from "../firebase/authContext";
import { members as memberService } from "../Lib/memberService";
import {
  changeSession,
  sessionKey,
  watchSessions,
} from "../Lib/attendanceService";
import {
  CheckCircle2,
  Circle,
  Search,
  X,
  CalendarCheck,
  LockKeyholeOpen,
  Loader2,
} from "lucide-react";

const today = () =>
  new Date().toLocaleDateString("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

const input =
  "rounded-lg border border-input bg-background p-3 text-sm w-full";

const button =
  "rounded-lg bg-primary text-primary-foreground px-4 py-3 text-sm font-semibold disabled:opacity-50 transition-colors";

const types = {
  sunday: "Sunday Service",
  midweek: "Midweek Service",
  special: "Special Service",
};

export default function AttendanceSessions() {
  const workspace = useOrganization();
  const { authUser } = useAuth();

  const [sessions, setSessions] = useState([]);
  const [members, setMembers] = useState([]);
  const [ready, setReady] = useState(false);
  const [membersReady, setMembersReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [confirmation, setConfirmation] = useState(null);

  const [selection, setSelection] = useState(() => ({
    date: today(),
    type: new Date().getDay() === 0 ? "sunday" : "midweek",
    number: "1",
  }));

  useEffect(
    () =>
      watchSessions(
        workspace,
        (list) => {
          setSessions(list);
          setReady(true);
        },
        (e) => {
          setReady(false);
          setError(e.message);
        }
      ),
    [workspace.organizationId]
  );

  useEffect(
    () =>
      memberService.subscribe(
        workspace,
        (list) => {
          setMembers(list);
          setMembersReady(true);
        },
        (e) => {
          setMembersReady(false);
          setError(e.message);
        }
      ),
    [workspace.organizationId]
  );

  const active = members.filter(
    (member) => member.status !== "inactive"
  );

  const current = sessions.find(
    (session) =>
      session.id ===
      sessionKey(
        selection.date,
        selection.type,
        selection.number
      )
  );

  const canWrite = workspace.can("attendance.edit");
  const canReopen = workspace.can("members.edit");

  const editable =
    ready &&
    membersReady &&
    canWrite &&
    current?.status === "open" &&
    !busy;

  // Return the save result so the confirmation dialog remains
  // open if Firestore rejects the requested action.
  async function act(action, value, target = selection) {
    setBusy(true);
    setError("");

    try {
      await changeSession(
        workspace,
        {
          date: target.date,
          type: target.type,
          number: target.number,
        },
        action,
        value,
        authUser.uid
      );

      return true;
    } catch (e) {
      setError(
        e.message || "Unable to save attendance. Try again."
      );

      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmation() {
    if (!confirmation || busy) return;

    const success = await act(
      confirmation.action,
      undefined,
      confirmation.selection
    );

    if (success) {
      setConfirmation(null);
    }
  }

  // Keep previously marked sessions editable without
  // discarding their recorded members.
  const headcountOnly =
    selection.type === "midweek" &&
    !(
      current?.presentMemberIds.length ||
      current?.rosterIds.length
    );

  const filteredMembers = members.filter(
    (member) =>
      (
        active.includes(member) ||
        current?.rosterIds.includes(member.id)
      ) &&
      (member.fullName || "")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );

  const adults =
    (current?.presentMemberIds.length || 0) +
    (current?.adultVisitorCount || 0);

  const children = current?.childrenCount || 0;

  return (
    <section className="space-y-4">
      {error && !confirmation && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      {!ready && (
        <p className="text-sm text-muted-foreground">
          Loading attendance…
        </p>
      )}

      {/* Service selection */}
      <div className="surface-card p-3 grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          Date
          <input
            type="date"
            className={input}
            value={selection.date}
            disabled={busy}
            onChange={(e) =>
              setSelection({
                ...selection,
                date: e.target.value,
              })
            }
          />
        </label>

        <label className="text-sm">
          Service
          <select
            className={input}
            value={selection.type}
            disabled={busy}
            onChange={(e) =>
              setSelection({
                ...selection,
                type: e.target.value,
              })
            }
          >
            {Object.entries(types).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          Service number
          <select
            className={input}
            value={selection.number}
            disabled={busy}
            onChange={(e) =>
              setSelection({
                ...selection,
                number: e.target.value,
              })
            }
          >
            {[1, 2, 3, 4, 5].map((number) => (
              <option key={number}>{number}</option>
            ))}
          </select>
        </label>
      </div>

      {!current ? (
        <button
          className={button}
          disabled={
            !ready ||
            !membersReady ||
            !canWrite ||
            busy ||
            !selection.date
          }
          onClick={() =>
            act(
              "start",
              selection.type === "midweek"
                ? []
                : active.map((member) => member.id)
            )
          }
        >
          Start attendance
        </button>
      ) : (
        <>
          {/* Attendance totals */}
          <div className="grid grid-cols-3 gap-2">
            {[
              ["Adults", adults],
              ["Children", children],
              ["Total", adults + children],
            ].map(([label, number]) => (
              <div
                key={label}
                className="surface-card p-3 text-center"
              >
                <div className="text-2xl font-bold text-primary">
                  {number}
                </div>

                <div className="text-xs text-muted-foreground">
                  {label}
                </div>
              </div>
            ))}
          </div>

          <p
            role="status"
            className="text-sm text-muted-foreground"
          >
            {busy
              ? "Saving…"
              : current.status === "closed"
                ? "Attendance closed"
                : error
                  ? "Save failed — retry"
                  : "Attendance open · saved"}
          </p>

          {/* Individual attendance is only required
              for services that use a member roster. */}
          {!headcountOnly && (
            <div className="surface-card overflow-hidden">
              <div className="relative border-b border-border p-3">
                <Search
                  size={18}
                  className="absolute left-6 top-1/2 -translate-y-1/2 text-muted-foreground"
                />

                <input
                  aria-label="Search members to mark present"
                  className={`${input} pl-10 pr-10`}
                  placeholder="Search member to mark present…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    className="absolute right-6 top-1/2 -translate-y-1/2"
                    onClick={() => setSearch("")}
                  >
                    <X size={18} />
                  </button>
                )}
              </div>

              <div className="max-h-[45vh] overflow-y-auto divide-y divide-border">
                {filteredMembers.map((member) => {
                  const present =
                    current.presentMemberIds.includes(member.id);

                  return (
                    <button
                      key={member.id}
                      type="button"
                      aria-pressed={present}
                      disabled={!editable}
                      onClick={() =>
                        act("mark", {
                          id: member.id,
                          present: !present,
                        })
                      }
                      className={`flex w-full items-center gap-3 p-4 text-left text-sm transition-colors ${
                        present
                          ? "bg-secondary text-primary"
                          : ""
                      }`}
                    >
                      {present ? (
                        <CheckCircle2
                          size={22}
                          className="shrink-0"
                        />
                      ) : (
                        <Circle
                          size={22}
                          className="shrink-0"
                        />
                      )}

                      <span className="flex-1">
                        {member.fullName}
                      </span>

                      {present && (
                        <span className="text-xs">
                          Present
                        </span>
                      )}
                    </button>
                  );
                })}

                {!filteredMembers.length && (
                  <p className="p-4 text-sm text-muted-foreground">
                    No matching members.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Additional headcounts */}
          <div className="surface-card p-3 grid grid-cols-2 gap-3">
            {[
              [
                headcountOnly ? "Total adults" : "Adult visitors",
                "adultVisitorCount",
              ],
              ["Children", "childrenCount"],
            ].map(([label, field]) => (
              <Count
                key={`${current.id}-${field}-${current[field]}`}
                label={label}
                value={current[field]}
                disabled={!editable}
                save={(count) =>
                  act("counts", { field, count })
                }
              />
            ))}
          </div>

          {current.status === "closed" && canReopen && (
            <button
              className={button}
              disabled={busy}
              onClick={() => {
                setError("");
                setConfirmation({
                  action: "reopen",
                  selection: { ...selection },
                });
              }}
            >
              Reopen attendance
            </button>
          )}

          {current.status === "open" && (
            <button
              className={`${button} w-full`}
              disabled={!editable}
              onClick={() => {
                setError("");
                setConfirmation({
                  action: "close",
                  selection: { ...selection },
                });
              }}
            >
              Close attendance
            </button>
          )}
        </>
      )}

      {confirmation && (
        <AttendanceConfirmation
          action={confirmation.action}
          adults={adults}
          children={children}
          busy={busy}
          error={error}
          onCancel={() => {
            setConfirmation(null);
            setError("");
          }}
          onConfirm={handleConfirmation}
        />
      )}
    </section>
  );
}

function Count({ label, value, disabled, save }) {
  const [draft, setDraft] = useState(
    value === 0 ? "" : String(value)
  );

  return (
    <label className="text-sm">
      {label}

      <input
        className={input}
        type="number"
        placeholder="0"
        min="0"
        max="100000"
        step="1"
        disabled={disabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const number = Number(draft);

          if (
            Number.isInteger(number) &&
            number >= 0 &&
            number <= 100000 &&
            number !== value
          ) {
            save(number);
          } else {
            setDraft(value === 0 ? "" : String(value));
          }
        }}
      />
    </label>
  );
}

function AttendanceConfirmation({
  action,
  adults,
  children,
  busy,
  error,
  onCancel,
  onConfirm,
}) {
  const isClosing = action === "close";
  const [visible, setVisible] = useState(false);

  // Prevent the page behind the dialog from scrolling,
  // particularly when attendance is being taken on a phone.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;

    document.body.style.overflow = "hidden";

    const frame = requestAnimationFrame(() => {
      setVisible(true);
    });

    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !busy) {
        onCancel();
      }

      // Keep keyboard navigation inside the confirmation dialog.
      if (event.key === "Tab") {
        const dialog = document.getElementById(
          "attendance-confirmation"
        );

        const focusable = dialog?.querySelectorAll(
          "button:not([disabled]), [tabindex='0']"
        );

        if (!focusable?.length) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (
          !dialog.contains(document.activeElement) ||
          (event.shiftKey && document.activeElement === first)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (
          !event.shiftKey &&
          document.activeElement === last
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () =>
      document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onCancel]);

  // Render outside the attendance page so parent containers
  // cannot clip the modal or interfere with its positioning.
  return createPortal(
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px] transition-opacity duration-200 motion-reduce:transition-none ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div
        id="attendance-confirmation"
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-confirmation-title"
        aria-describedby="attendance-confirmation-description"
        className={`surface-card w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-border p-5 shadow-xl sm:p-6 transition-all duration-200 motion-reduce:transition-none ${
          visible
            ? "translate-y-0 scale-100 opacity-100"
            : "translate-y-3 scale-95 opacity-0"
        }`}
      >
        <div className="flex items-start justify-between mb-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-primary">
            {isClosing ? (
              <CalendarCheck size={23} />
            ) : (
              <LockKeyholeOpen size={23} />
            )}
          </div>

          <button
            type="button"
            aria-label="Close dialog"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-secondary disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        <h2
          id="attendance-confirmation-title"
          className="text-xl font-semibold tracking-tight text-foreground"
        >
          {isClosing
            ? "Close attendance?"
            : "Reopen attendance?"}
        </h2>

        <p
          id="attendance-confirmation-description"
          className="mt-2 text-sm leading-relaxed text-muted-foreground"
        >
          {isClosing
            ? "Please confirm the attendance figures before closing this service."
            : "Reopening this session will allow attendance figures to be edited again."}
        </p>

        {isClosing && (
          <>
            <div className="my-5 grid grid-cols-3 divide-x divide-border rounded-xl bg-background border border-border py-4">
              {[
                ["Adults", adults],
                ["Children", children],
                ["Total", adults + children],
              ].map(([label, number]) => (
                <div key={label} className="text-center">
                  <p className="text-2xl font-bold tabular-nums text-primary">
                    {number}
                  </p>

                  <p className="mt-1 text-xs text-muted-foreground">
                    {label}
                  </p>
                </div>
              ))}
            </div>

            <p className="text-sm leading-relaxed text-muted-foreground">
              Once closed, only an administrator can reopen
              this attendance record.
            </p>
          </>
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-border px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`${button} flex items-center justify-center gap-2`}
          >
            {busy && (
              <Loader2 size={16} className="animate-spin" />
            )}

            {busy
              ? "Saving…"
              : isClosing
                ? "Close Attendance"
                : "Reopen Attendance"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
