import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from "firebase/firestore";
import { db } from "../../firebase/firebase";

const formatMemberName = (member) => {
  const fullName = String(member.fullName || "").trim();
  if (fullName) return fullName;

  const firstName = String(member.firstName || "").trim();
  const lastName = String(member.lastName || "").trim();
  const fallbackName = `${firstName} ${lastName}`.trim();

  return fallbackName || member.name || "Unnamed Member";
};

const normalizePhone = (member) =>
  member.phoneNumber || member.phone || member.mobile || "";

const AddMemberModal = ({
  open,
  loadingChurchMembers,
  availableMembers,
  isAddingMember,
  onClose,
  onAddMember,
}) => {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-start justify-center px-4 pt-24">
      <div className="w-full max-w-md rounded-lg bg-card p-6 shadow-xl border border-border">
        <h2 className="text-xl font-bold text-foreground mb-4">
          Add Member from Church List
        </h2>

        {loadingChurchMembers ? (
          <p className="text-muted-foreground mb-6">Loading members...</p>
        ) : availableMembers.length === 0 ? (
          <p className="text-muted-foreground mb-6">
            All church members are already in the youth group
          </p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto mb-6">
            {availableMembers.map((member) => (
              <button
                key={member.id}
                onClick={() => onAddMember(member)}
                disabled={isAddingMember}
                className="w-full text-left px-4 py-3 rounded-lg border border-border hover:bg-muted transition-colors disabled:opacity-50"
              >
                <p className="font-semibold text-foreground">
                  {formatMemberName(member)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {normalizePhone(member) || "-"}
                </p>
              </button>
            ))}
          </div>
        )}

        <button
          onClick={onClose}
          className="w-full px-4 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg font-semibold transition-colors"
          disabled={isAddingMember}
        >
          Close
        </button>
      </div>
    </div>,
    document.body
  );
};

const YouthMembersPage = () => {
  const [youthMembers, setYouthMembers] = useState([]);
  const [churchMembers, setChurchMembers] = useState([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [loadingYouthMembers, setLoadingYouthMembers] = useState(true);
  const [loadingChurchMembers, setLoadingChurchMembers] = useState(true);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const unsubscribeYouthMembers = onSnapshot(
      collection(db, "youth-members"),
      (snapshot) => {
        const membersData = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));
        setYouthMembers(membersData);
        setLoadingYouthMembers(false);
      },
      (error) => {
        console.error("Error loading youth members:", error);
        setLoadingYouthMembers(false);
      }
    );

    const unsubscribeChurchMembers = onSnapshot(
      collection(db, "members"),
      (snapshot) => {
        const membersData = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));
        setChurchMembers(membersData);
        setLoadingChurchMembers(false);
      },
      (error) => {
        console.error("Error loading church members:", error);
        setLoadingChurchMembers(false);
      }
    );

    return () => {
      unsubscribeYouthMembers();
      unsubscribeChurchMembers();
    };
  }, []);

  const loading = loadingYouthMembers || loadingChurchMembers;

  const availableMembers = useMemo(() => {
    const youthMemberIds = new Set(
      youthMembers.map((member) => member.memberId || member.id)
    );

    return churchMembers.filter((member) => !youthMemberIds.has(member.id));
  }, [churchMembers, youthMembers]);

  const handleAddMember = async (member) => {
    if (!member || isAddingMember) return;

    try {
      setIsAddingMember(true);
      setErrorMsg("");

      const memberName = formatMemberName(member);

      await setDoc(doc(db, "youth-members", member.id), {
        memberId: member.id,
        fullName: member.fullName || memberName,
        name: memberName,
        phone: normalizePhone(member),
        joinedDate: new Date().toISOString().split("T")[0],
        addedDate: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        totalScheduled: 0,
        totalPresent: 0,
      });

      setShowAddModal(false);
    } catch (error) {
      console.error("Error adding member:", error);
      setErrorMsg("Failed to add member to youth group.");
    } finally {
      setIsAddingMember(false);
    }
  };

  const handleDeleteMember = async (id) => {
    const shouldDelete = window.confirm(
      "Are you sure you want to remove this member from the youth group?"
    );

    if (!shouldDelete) return;

    try {
      setDeletingId(id);
      setErrorMsg("");
      await deleteDoc(doc(db, "youth-members", id));
    } catch (error) {
      console.error("Error deleting member:", error);
      setErrorMsg("Failed to remove member.");
    } finally {
      setDeletingId("");
    }
  };

  const handleCall = (phone) => {
    if (!phone) return;
    window.location.href = `tel:${phone}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Youth Members</h1>
          <p className="text-muted-foreground mt-1">
            Manage youth group membership
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition-colors disabled:opacity-50"
          disabled={loadingChurchMembers}
        >
          Add Member
        </button>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="bg-card rounded-lg border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-muted border-b border-border">
                <th className="px-6 py-4 text-left text-sm font-semibold text-foreground">
                  Name
                </th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-foreground">
                  Phone Number
                </th>
                <th className="px-6 py-4 text-right text-sm font-semibold text-foreground">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-muted-foreground">
                    Loading youth members...
                  </td>
                </tr>
              ) : youthMembers.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-muted-foreground">
                    No youth members added yet
                  </td>
                </tr>
              ) : (
                youthMembers.map((member) => (
                  <tr
                    key={member.id}
                    className="border-b border-border hover:bg-muted/50 transition-colors"
                  >
                    <td className="px-6 py-4 text-foreground font-medium">
                      {member.fullName || member.name}
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {member.phone || "-"}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => handleCall(member.phone)}
                          className="px-3 py-2 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded font-semibold text-sm transition-colors disabled:opacity-50"
                          title="Call member"
                          disabled={!member.phone}
                        >
                          Call
                        </button>
                        <button
                          onClick={() => handleDeleteMember(member.id)}
                          className="px-3 py-2 bg-red-100 hover:bg-red-200 text-red-700 rounded font-semibold text-sm transition-colors disabled:opacity-50"
                          title="Remove member"
                          disabled={deletingId === member.id}
                        >
                          {deletingId === member.id ? "Deleting..." : "Delete"}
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

      <AddMemberModal
        open={showAddModal}
        loadingChurchMembers={loadingChurchMembers}
        availableMembers={availableMembers}
        isAddingMember={isAddingMember}
        onClose={() => setShowAddModal(false)}
        onAddMember={handleAddMember}
      />
    </div>
  );
};

export default YouthMembersPage;