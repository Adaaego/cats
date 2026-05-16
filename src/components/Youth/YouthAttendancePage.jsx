'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase/firebase';

const normalizeYouthMember = (docSnap) => {
  const data = docSnap.data();

  return {
    id: docSnap.id,
    memberId: data?.memberId || docSnap.id,
    name: data?.name || 'Unnamed Member',
    totalScheduled: Number(data?.totalScheduled ?? data?.totalSchedules ?? 0) || 0,
    totalPresent: Number(data?.totalPresent ?? 0) || 0,
  };
};

const YouthAttendancePage = () => {
  const [youthMembers, setYouthMembers] = useState([]);
  const [totalSessions, setTotalSessions] = useState(0);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [loadingRosters, setLoadingRosters] = useState(true);

  useEffect(() => {
    const unsubscribeMembers = onSnapshot(
      collection(db, 'youth-members'),
      (snapshot) => {
        const membersData = snapshot.docs
          .map(normalizeYouthMember)
          .sort((a, b) => a.name.localeCompare(b.name));

        setYouthMembers(membersData);
        setLoadingMembers(false);
      },
      (error) => {
        console.error('Error loading youth members:', error);
        setLoadingMembers(false);
      }
    );

    const unsubscribeRosters = onSnapshot(
      collection(db, 'youth-rosters'),
      (snapshot) => {
        setTotalSessions(snapshot.size);
        setLoadingRosters(false);
      },
      (error) => {
        console.error('Error loading youth rosters:', error);
        setLoadingRosters(false);
      }
    );

    return () => {
      unsubscribeMembers();
      unsubscribeRosters();
    };
  }, []);

  const loading = loadingMembers || loadingRosters;

  const attendanceData = useMemo(() => {
    return youthMembers.map((member) => {
      const attendancePercentage =
        member.totalScheduled > 0
          ? (member.totalPresent / member.totalScheduled) * 100
          : 0;

      return {
        memberId: member.memberId,
        name: member.name,
        totalScheduled: member.totalScheduled,
        totalPresent: member.totalPresent,
        attendancePercentage,
      };
    });
  }, [youthMembers]);

  const stats = useMemo(() => {
    let totalPresent = 0;
    let totalScheduled = 0;

    attendanceData.forEach((row) => {
      totalPresent += row.totalPresent;
      totalScheduled += row.totalScheduled;
    });

    return {
      totalMembers: youthMembers.length,
      totalSessions,
      averageAttendanceRate:
        totalScheduled > 0 ? (totalPresent / totalScheduled) * 100 : 0,
    };
  }, [attendanceData, youthMembers.length, totalSessions]);

  if (loading) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        Loading attendance data...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
          <p className="text-sm font-semibold text-slate-600 uppercase">Total Members</p>
          <p className="text-3xl font-bold text-slate-900 mt-2">{stats.totalMembers}</p>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
          <p className="text-sm font-semibold text-slate-600 uppercase">Total Sessions</p>
          <p className="text-3xl font-bold text-slate-900 mt-2">{stats.totalSessions}</p>
        </div>

        <div className="bg-white rounded-lg border border-emerald-200 p-6 shadow-sm">
          <p className="text-sm font-semibold text-emerald-700 uppercase">Avg Attendance</p>
          <p className="text-3xl font-bold text-emerald-600 mt-2">
            {stats.averageAttendanceRate.toFixed(1)}%
          </p>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="px-6 py-4 text-left font-semibold text-sm">Member Name</th>
                <th className="px-6 py-4 text-center font-semibold text-sm">Total Scheduled</th>
                <th className="px-6 py-4 text-center font-semibold text-sm">Total Present</th>
                <th className="px-6 py-4 text-center font-semibold text-sm">Attendance %</th>
              </tr>
            </thead>
            <tbody>
              {attendanceData.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                    No attendance data available
                  </td>
                </tr>
              ) : (
                attendanceData.map((row, idx) => (
                  <tr
                    key={row.memberId}
                    className={`border-t border-slate-200 ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                    } hover:bg-slate-100 transition-colors`}
                  >
                    <td className="px-6 py-4 font-medium text-foreground">{row.name}</td>
                    <td className="px-6 py-4 text-center">
                      <span className="font-semibold text-slate-900">
                        {row.totalScheduled}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span
                        className={`font-semibold ${
                          row.totalPresent > 0 ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      >
                        {row.totalPresent}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-sm font-semibold ${
                          row.attendancePercentage >= 80
                            ? 'bg-emerald-100 text-emerald-700'
                            : row.attendancePercentage >= 50
                            ? 'bg-orange-100 text-orange-700'
                            : row.totalScheduled === 0
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {row.totalScheduled === 0 ? '—' : `${row.attendancePercentage.toFixed(1)}%`}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default YouthAttendancePage;