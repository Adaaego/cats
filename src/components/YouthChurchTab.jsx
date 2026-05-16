
import { useEffect, useState } from 'react';
import { collection, getDocs, query, serverTimestamp, where, doc, setDoc } from 'firebase/firestore';
import YouthOverviewPage from "./Youth/YouthOverviewPage";
import YouthAttendancePage from "./Youth/YouthAttendancePage";
import YouthMembersPage from "./Youth/YouthMembersPage";
import YouthRosterPage from "./Youth/YouthRosterPage";
import { db } from '../firebase/firebase';

const YouthChurchTab = () => {
  const [currentPage, setCurrentPage] = useState('overview');
  const [initializingYouthFund, setInitializingYouthFund] = useState(true);

  useEffect(() => {
    const initializeYouthFund = async () => {
      try {
        const walletsRef = collection(db, 'wallets');
        const youthFundQuery = query(walletsRef, where('name', '==', 'Youth Fund'));
        const youthFundSnapshot = await getDocs(youthFundQuery);

        if (youthFundSnapshot.empty) {
          await setDoc(doc(db, 'wallets', 'youth-fund'), {
            name: 'Youth Fund',
            openingBalance: 0,
            currentBalance: 0,
            previousBalance: 0,
            value: 0,
            description: 'Dedicated fund for youth church activities',
            createdAt: serverTimestamp(),
            lastUpdated: serverTimestamp(),
          });
        }
      } catch (error) {
        console.error('Error initializing youth fund:', error);
      } finally {
        setInitializingYouthFund(false);
      }
    };

    initializeYouthFund();
  }, []);

  const pages = [
    { id: 'overview', label: 'Overview' },
    { id: 'members', label: 'Members' },
    { id: 'rosters', label: 'Rosters' },
    { id: 'attendance', label: 'Attendance' },
  ];

  const renderPage = () => {
    switch (currentPage) {
      case 'overview':
        return <YouthOverviewPage />;
      case 'members':
        return <YouthMembersPage />;
      case 'rosters':
        return <YouthRosterPage />;
      case 'attendance':
        return <YouthAttendancePage />;
      default:
        return <YouthOverviewPage />;
    }
  };

  if (initializingYouthFund) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-muted-foreground">Loading Youth Church...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 text-white px-6 py-8 rounded-lg">
        <h1 className="text-3xl font-bold">Youth Church Management</h1>
        <p className="text-slate-300 mt-2">
          Manage youth members, rosters, and attendance tracking
        </p>
      </div>

      <div className="flex gap-2 border-b-2 border-slate-200">
        {pages.map((page) => (
          <button
            key={page.id}
            onClick={() => setCurrentPage(page.id)}
            className={`px-6 py-4 font-semibold text-sm transition-all border-b-4 ${
              currentPage === page.id
                ? 'border-slate-900 text-slate-900 bg-slate-50'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {page.label}
          </button>
        ))}
      </div>

      <div>{renderPage()}</div>
    </div>
  );
};

export default YouthChurchTab;