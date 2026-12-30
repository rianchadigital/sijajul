import React, { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { PanelLeftOpen, Loader2 } from 'lucide-react';
import { auth, logOut, hasActiveSessionToken } from './lib/firebase';
import { storageService } from './services/storageService';
import { dbSyncService, BackendUnavailableError } from './services/dbSyncService';
import { gasService } from './services/gasService';
import { User } from './types';

// Layout Components
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { MobileNav } from './components/layout/MobileNav';
import { NotificationDrawer } from './components/common/NotificationDrawer';
import { GlobalSearchModal } from './components/common/GlobalSearchModal';
import { WhatsappBotModal } from './components/common/WhatsappBotModal';
import { FloatingRobotButton } from './components/common/FloatingRobotButton';

// Views
import { LoginView } from './views/LoginView';
import { DashboardView } from './views/DashboardView';
import { StockView } from './views/StockView';
import { RequestView } from './views/RequestView';
import { ApprovalView } from './views/ApprovalView';
import { DroppingView } from './views/DroppingView';
import { ReceivingView } from './views/ReceivingView';
import { BastView } from './views/BastView';
import { SbbkView } from './views/SbbkView';
import { StockCardView } from './views/StockCardView';
import { MutationView } from './views/MutationView';
import { StockOpnameView } from './views/StockOpnameView';
import { ReportsView } from './views/ReportsView';
import { MasterItemView } from './views/MasterItemView';
import { MasterCategoryView } from './views/MasterCategoryView';
import { MasterWarehouseView } from './views/MasterWarehouseView';
import { MasterUserView } from './views/MasterUserView';
import { AuditLogView } from './views/AuditLogView';
import { SettingsView } from './views/SettingsView';
import { ProposalView } from './views/ProposalView';
import { IncomingItemView } from './views/IncomingItemView';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeView, setActiveView] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlView = params.get('view');
        if (urlView) return urlView;
      } catch {}
    }
    return 'dashboard';
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('sijajul_sidebar_collapsed') === 'true';
    }
    return false;
  });
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [botModalOpen, setBotModalOpen] = useState(false);

  const handleToggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen((prev) => !prev);
    } else {
      setIsSidebarCollapsed((prev) => {
        const next = !prev;
        if (typeof window !== 'undefined') {
          localStorage.setItem('sijajul_sidebar_collapsed', String(next));
        }
        return next;
      });
    }
  };

  // Badge counts
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);
  const [pendingDroppingCount, setPendingDroppingCount] = useState(0);
  const [pendingReceivingCount, setPendingReceivingCount] = useState(0);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [, setSyncVersion] = useState(0);

  const refreshBadgesAndStats = useCallback(() => {
    const requests = storageService.getRequests();
    const droppings = storageService.getDroppings();
    const notifs = storageService.getNotifications();

    const pendingAppr = requests.filter((r) => r.status === 'DIAJUKAN' || r.status === 'DIPERIKSA').length;
    const pendingDrp = requests.filter((r) => r.status === 'DISETUJUI').length;
    const pendingRec = droppings.filter((d) => d.status !== 'SELESAI' && d.status !== 'DITERIMA').length;
    const unread = notifs.filter((n) => !(n.isRead || n.dibaca)).length;

    setPendingApprovalCount(pendingAppr);
    setPendingDroppingCount(pendingDrp);
    setPendingReceivingCount(pendingRec);
    setUnreadNotifsCount(unread);
  }, []);

  // Listen to Firebase Auth state & start silent 1-second PostgreSQL background refresh
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        if (hasActiveSessionToken()) {
          setAuthReady(true);
          return;
        }
        dbSyncService.stopAutoRefresh();
        storageService.setCurrentUser(null);
        setCurrentUser(null);
        setAuthReady(true);
        return;
      }

      try {
        const user = await dbSyncService.fetchCurrentUser();
        if (!active) return;
        if (user) {
          setCurrentUser(user);
          await dbSyncService.pullState(true);
          refreshBadgesAndStats();
          setSyncVersion((v) => v + 1);
          dbSyncService.startAutoRefresh(1000, () => {
            refreshBadgesAndStats();
            setSyncVersion((v) => v + 1);
          });
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        if (err instanceof BackendUnavailableError) {
          const cached = storageService.getCurrentUser();
          const fallbackUser: User = cached || {
            id: `USR-${fbUser.uid.slice(0, 12)}`,
            username: (fbUser.email || fbUser.uid).split('@')[0].toLowerCase(),
            nama: fbUser.displayName || fbUser.email?.split('@')[0] || 'Pengguna Google',
            email: fbUser.email || undefined,
            jabatan: 'Pegawai',
            unitKerja: 'Puskesmas Kepulauan Seribu Selatan',
            tempatTugas: 'Puskesmas Kepulauan Seribu Selatan',
            role: 'PEGAWAI',
            statusAktif: true,
          };
          setCurrentUser(fallbackUser);
          void gasService.syncAllFromSheets().then(() => {
            if (!active) return;
            refreshBadgesAndStats();
            setSyncVersion((v) => v + 1);
          });
        } else {
          console.error('Auth bootstrap error:', err);
          setCurrentUser(storageService.getCurrentUser());
        }
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
      dbSyncService.stopAutoRefresh();
    };
  }, [refreshBadgesAndStats]);

  useEffect(() => {
    refreshBadgesAndStats();
  }, [refreshBadgesAndStats, activeView]);

  useEffect(() => {
    const handleDataUpdated = () => {
      refreshBadgesAndStats();
      setSyncVersion((v) => v + 1);
    };

    window.addEventListener('sijajul_data_updated', handleDataUpdated);
    window.addEventListener('sijajul_autosync_completed', handleDataUpdated);
    return () => {
      window.removeEventListener('sijajul_data_updated', handleDataUpdated);
      window.removeEventListener('sijajul_autosync_completed', handleDataUpdated);
    };
  }, [refreshBadgesAndStats]);

  // Global shortcut for search: Ctrl+K or Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleNavigate = (viewId: string) => {
    setActiveView(viewId);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    dbSyncService.stopAutoRefresh();
    storageService.setCurrentUser(null);
    await logOut();
    setCurrentUser(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-600 gap-2.5 text-sm font-semibold">
        <Loader2 className="w-5 h-5 animate-spin text-teal-700" />
        <span>Memuat aplikasi...</span>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginView
        onLoginSuccess={(u) => {
          setCurrentUser(u);
          setActiveView('dashboard');
          refreshBadgesAndStats();
          if (!dbSyncService.isStaticHost()) {
            dbSyncService.startAutoRefresh(1000, () => {
              refreshBadgesAndStats();
              setSyncVersion((v) => v + 1);
            });
          }
        }}
      />
    );
  }

  const renderActiveView = () => {
    switch (activeView) {
      case 'dashboard':
        return <DashboardView onNavigate={handleNavigate} currentUser={currentUser} />;
      case 'stock':
      case 'stok':
        return <StockView onNavigate={handleNavigate} currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} />;
      case 'barang_masuk':
      case 'barang-masuk':
      case 'incoming':
        return <IncomingItemView currentUser={currentUser} onNavigate={handleNavigate} onRefreshStats={refreshBadgesAndStats} />;
      case 'request':
      case 'permintaan':
        return <RequestView currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} />;
      case 'usulan_barang':
      case 'usulan':
      case 'proposal':
        return <ProposalView currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} />;
      case 'approval':
        return <ApprovalView currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} onNavigate={handleNavigate} />;
      case 'dropping':
        return <DroppingView currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} onNavigate={handleNavigate} />;
      case 'receiving':
      case 'penerimaan':
        return <ReceivingView onNavigate={handleNavigate} currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} />;
      case 'bast':
        return <BastView currentUser={currentUser} />;
      case 'sbbk':
        return <SbbkView currentUser={currentUser} />;
      case 'kartu_stok':
      case 'kartu-stok':
        return <StockCardView currentUser={currentUser} />;
      case 'mutasi':
        return <MutationView currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} />;
      case 'opname':
        return <StockOpnameView currentUser={currentUser} onRefreshStats={refreshBadgesAndStats} />;
      case 'laporan':
        return <ReportsView currentUser={currentUser} />;
      case 'master_barang':
      case 'master-barang':
        return <MasterItemView currentUser={currentUser} />;
      case 'master_kategori':
      case 'master-kategori':
        return <MasterCategoryView currentUser={currentUser} />;
      case 'master_gudang':
      case 'master-gudang':
        return <MasterWarehouseView currentUser={currentUser} />;
      case 'master_pegawai':
      case 'master-pegawai':
      case 'profil':
        return <MasterUserView currentUser={currentUser} />;
      case 'audit_log':
      case 'audit-log':
        return <AuditLogView currentUser={currentUser} />;
      case 'pengaturan':
        return <SettingsView currentUser={currentUser} onRefreshAll={refreshBadgesAndStats} />;
      default:
        return <DashboardView onNavigate={handleNavigate} currentUser={currentUser} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900 antialiased selection:bg-teal-700 selection:text-white">
      {/* Top Navbar */}
      <Navbar
        currentUser={currentUser}
        activeView={activeView}
        onNavigate={handleNavigate}
        onToggleSidebar={handleToggleSidebar}
        isSidebarCollapsed={isSidebarCollapsed}
        onOpenNotifs={() => setNotifDrawerOpen(true)}
        onLogout={handleLogout}
        unreadNotifCount={unreadNotifsCount}
      />

      {/* Floating Reopen Menu Tab (when desktop sidebar is hidden) */}
      {isSidebarCollapsed && (
        <button
          onClick={handleToggleSidebar}
          className="hidden md:flex fixed left-0 top-20 z-20 bg-teal-800 hover:bg-teal-700 text-white py-2 px-3 rounded-r-xl shadow-lg border-y border-r border-teal-600 items-center gap-1.5 text-xs font-bold transition-all cursor-pointer hover:pl-4 group"
          title="Tampilkan Menu Samping"
        >
          <PanelLeftOpen className="w-4 h-4 text-teal-200 group-hover:scale-110 transition-transform" />
          <span>Buka Menu</span>
        </button>
      )}

      {/* Main App Layout */}
      <div className="flex-1 flex pt-16 pb-20 md:pb-8">
        <Sidebar
          activeView={activeView}
          onNavigate={handleNavigate}
          currentUser={currentUser}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
          pendingApprovalCount={pendingApprovalCount}
          pendingDroppingCount={pendingDroppingCount}
          pendingReceivingCount={pendingReceivingCount}
        />

        <main
          className={`flex-1 min-w-0 p-4 sm:p-6 lg:p-8 transition-all duration-200 ${
            isSidebarCollapsed ? 'w-full max-w-none px-4 sm:px-8 lg:px-10' : 'max-w-7xl mx-auto w-full'
          }`}
        >
          {renderActiveView()}
        </main>
      </div>

      <MobileNav
        activeView={activeView}
        onNavigate={handleNavigate}
        currentUser={currentUser}
        pendingApprovalCount={pendingApprovalCount}
      />

      <NotificationDrawer
        isOpen={notifDrawerOpen}
        onClose={() => setNotifDrawerOpen(false)}
        onNavigate={handleNavigate}
        onMarkAllRead={refreshBadgesAndStats}
      />

      <GlobalSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onNavigate={handleNavigate}
      />

      <FloatingRobotButton onClick={() => setBotModalOpen(true)} />

      <WhatsappBotModal
        isOpen={botModalOpen}
        onClose={() => setBotModalOpen(false)}
      />
    </div>
  );
}
