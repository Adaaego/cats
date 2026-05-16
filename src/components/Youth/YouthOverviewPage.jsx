
import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebase/firebase';

const normalizeText = (value) => String(value || '').trim().toLowerCase();

const formatCurrency = (value) =>
  `GHS ${Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const YouthOverviewPage = () => {
  const [stats, setStats] = useState({
    totalMembers: 0,
    totalRosters: 0,
  });
  const [youthFundBalance, setYouthFundBalance] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let walletsLoaded = false;
    let membersLoaded = false;
    let rostersLoaded = false;

    const finishLoading = () => {
      if (walletsLoaded && membersLoaded && rostersLoaded) {
        setLoading(false);
      }
    };

    const unsubscribeWallets = onSnapshot(
      collection(db, 'wallets'),
      (snapshot) => {
        const walletList = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));

        const youthFundWallet = walletList.find(
          (wallet) => normalizeText(wallet.name) === 'youth fund'
        );

        setYouthFundBalance(
          Number(
            youthFundWallet?.currentBalance ??
              youthFundWallet?.value ??
              youthFundWallet?.balance ??
              0
          ) || 0
        );

        walletsLoaded = true;
        finishLoading();
      },
      (error) => {
        console.error('Error loading wallets:', error);
        walletsLoaded = true;
        finishLoading();
      }
    );

    const unsubscribeMembers = onSnapshot(
      collection(db, 'youth-members'),
      (snapshot) => {
        setStats((prev) => ({
          ...prev,
          totalMembers: snapshot.size,
        }));

        membersLoaded = true;
        finishLoading();
      },
      (error) => {
        console.error('Error loading youth members:', error);
        membersLoaded = true;
        finishLoading();
      }
    );

    const unsubscribeRosters = onSnapshot(
      collection(db, 'youth-rosters'),
      (snapshot) => {
        setStats((prev) => ({
          ...prev,
          totalRosters: snapshot.size,
        }));

        rostersLoaded = true;
        finishLoading();
      },
      (error) => {
        console.error('Error loading youth rosters:', error);
        rostersLoaded = true;
        finishLoading();
      }
    );

    return () => {
      unsubscribeWallets();
      unsubscribeMembers();
      unsubscribeRosters();
    };
  }, []);

  const cardClass =
    'bg-white border border-border rounded-lg p-6 shadow-sm hover:shadow-md transition-shadow';

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Overview</h2>
        <p className="text-muted-foreground mt-1">
          Youth church summary and key metrics
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className={cardClass}>
          <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Youth Fund Balance
          </p>
          <p className="text-4xl font-bold text-slate-900 mt-4">
            {loading ? 'GHS 0.00' : formatCurrency(youthFundBalance)}
          </p>
          <p className="text-xs text-muted-foreground mt-3">
            Total available funds for youth activities
          </p>
        </div>

        <div className={cardClass}>
          <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Total Members
          </p>
          <p className="text-4xl font-bold text-slate-900 mt-4">
            {loading ? 0 : stats.totalMembers}
          </p>
          <p className="text-xs text-muted-foreground mt-3">
            Active youth church members
          </p>
        </div>

        <div className={cardClass}>
          <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Total Rosters
          </p>
          <p className="text-4xl font-bold text-slate-900 mt-4">
            {loading ? 0 : stats.totalRosters}
          </p>
          <p className="text-xs text-muted-foreground mt-3">
            Created cleaning schedules
          </p>
        </div>
      </div>
    </div>
  );
};

export default YouthOverviewPage;