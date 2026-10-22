import React, { useState, useEffect, useCallback, useTransition, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import TopNav, { ROLE_LABEL, OPEN_STYLE_POPUP_EVENT } from './components/TopNav';
import AppSidebar from './components/layout/AppSidebar';
import MainContent from './components/MainContent';
import FloatingCFOChat from './components/FloatingCFOChat';
import { BotProgressBar } from './components/shared/BotProgressBar';
import OfflineIndicator from './components/OfflineIndicator';
import DevUpdateBanner from './components/DevUpdateBanner';
import AuthGate from './components/AuthGate';
import GlobalSearch from './components/layout/GlobalSearch';
import { useAppData } from './hooks/useAppData';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { useTheme, readLastClassicTheme } from './hooks/useTheme';
import { useLayoutMode } from './hooks/useLayoutMode';
import { SIDEBAR_STYLE_IDS, SOFT_UI_THEME_ID } from './constants/themes';
import { SIDEBAR_SECTIONS, OVERVIEW_TAB_IDS, navActiveId } from './constants/navigation';
import { TOPBAR_TITLE_SLOT_ID } from './components/overview/overviewChrome';
// Áp kiểu chữ đã chọn (data-font) ngay khi app nạp.
import './hooks/useFontChoice';
// Áp màu chính người dùng đã chọn (nền chuyển màu + màu nhấn) ngay khi app nạp.
import './hooks/useAccentColor';
import { readLocalDisplayName } from './services/displayName';
import { useMyAccount } from './services/myAccount';
import { registerServiceWorker } from './registerServiceWorker';
import { getCurrentSession, signOut } from './services/auth';
import { supabase } from './services/supabase';
import { INVENTORY_COST_METHOD_STORAGE_KEY } from './src/lib/businessLogic.inventory';
import type { AppAlert } from './types';

const SettingsCenter = lazy(() => import('./components/settings/SettingsCenter'));

// Tự động thêm Supabase Bearer token cho request API cùng origin.
// Không dùng VITE_INTERNAL_API_KEY ở client vì biến VITE_* nằm trong bundle public.
const _nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : (input instanceof Request ? input.url : String(input));
  if (url.startsWith('/api')) {
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has('Authorization')) {
      const session = await getCurrentSession().catch(() => null);
      if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
    }
    return _nativeFetch(input, { ...init, headers });
  }
  return _nativeFetch(input, init);
};

const App: React.FC = () => {
  // Register Service Worker — chỉ bật trong production
  // Dev mode: service worker cache hàng trăm Vite module → block browser thread → trang treo
  useEffect(() => {
    if (import.meta.env.PROD) {
      registerServiceWorker({
        onSuccess: () => {
          console.log('✅ PWA ready to work offline!');
        },
        onUpdate: () => {
          console.log('🔄 New version available!');
        },
        onOffline: () => {
          console.log('📴 Working offline');
        },
        onOnline: () => {
          console.log('🌐 Back online, syncing data...');
        },
      });
    }
  }, []);
  const {
    data,
    brandProfile,
    setBrandProfile,
    chatMessages,
    setChatMessages,
    isSyncing,
    isCloudConnected,
    showResigned,
    setShowResigned,
    diagnosisRange,
    setDiagnosisRange,
    diagStartDate,
    setDiagStartDate,
    diagEndDate,
    setDiagEndDate,
    suggestedFocusProducts,
    breakEvenAnalysis,
    fetchData,
    silentSync,
    updateData,
    updateSurgical,
    applyRevenueDelta,
    applyLocalOnly,
    applyRevenueDeltaLocal,
    deletePosOrderTx,
    cancelPosReturnTx,
    editPosOrderTx,
    placePosOrderTx,
    mergeRemoteUpdate,
    loadInventoryOut,
    pushBatch,
    syncErrors,
    lastSyncTime,
    pendingCount,
    offlinePendingCount,
    offlineOrderPendingCount,
    drainQueue,
    isDraining,
    isDataReady,
  } = useAppData();

  useRealtimeSync(mergeRemoteUpdate);

  const { themeId, setThemeId, customization, updateCustomization, resetCustomization } =
    useTheme();
  const { layoutMode, setLayoutMode, sidebarCollapsed, toggleSidebarCollapsed } = useLayoutMode();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Bố cục mới chỉ dùng các phong cách trong SIDEBAR_STYLE_IDS (hiện: Soft UI); bố cục cũ không dùng chúng.
  // Đổi bố cục thì giao diện tự theo: cũ → mới = Soft UI, mới → cũ = giao diện cũ máy này dùng lần trước.
  useEffect(() => {
    const isStyle = SIDEBAR_STYLE_IDS.includes(themeId);
    if (layoutMode === 'sidebar' && !isStyle) setThemeId(SOFT_UI_THEME_ID);
    else if (layoutMode === 'classic' && isStyle) setThemeId(readLastClassicTheme());
  }, [layoutMode, themeId, setThemeId]);
  const [alerts, setAlerts] = useState<AppAlert[]>([]);
  const [userRole, setUserRole] = useState<string>('owner');
  const [userDisplayName, setUserDisplayName] = useState<string>('');
  const [managerUnlocked, setManagerUnlocked] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const [navPending, startNav] = useTransition();

  // activeTab dẫn xuất trực tiếp từ URL — không cần state riêng
  const rawPath = location.pathname.replace(/^\//, '').trim();
  const activeTab = rawPath === 'dashboard' ? 'overview' : (rawPath || (userRole === 'cashier' ? 'pos' : 'overview'));

  // Role + tên lấy từ hồ sơ tài khoản dùng chung (services/myAccount) — đổi tên ở Cài đặt là menu đổi ngay.
  const myAccount = useMyAccount();
  useEffect(() => {
    if (!myAccount.loaded) return;
    setUserRole(myAccount.role || 'owner');
    setUserDisplayName(myAccount.shortName || myAccount.fullName || readLocalDisplayName() || myAccount.email);
  }, [myAccount]);

  // Quyền "xem lương": tài khoản không có quyền thì không vào được các trang lương
  const isPayrollTab = activeTab === 'payroll' || activeTab.startsWith('payroll-');
  useEffect(() => {
    if (isPayrollTab && myAccount.loaded && !myAccount.permissions.viewPayroll) {
      navigate('/overview', { replace: true });
    }
  }, [isPayrollTab, myAccount, navigate]);

  // Thu ngân: nếu không phải /pos và chưa được unlock → redirect về /pos
  useEffect(() => {
    if (userRole === 'cashier' && !managerUnlocked && activeTab !== 'pos') {
      navigate('/pos', { replace: true });
    }
    // Khi vào /pos → reset unlock
    if (activeTab === 'pos') {
      setManagerUnlocked(false);
    }
  }, [userRole, activeTab, managerUnlocked, navigate]);

  // Chỉ gọi navigate — URL là nguồn sự thật duy nhất
  const handleSetActiveTab = useCallback((id: string) => {
    const normalized = id === 'dashboard' ? 'overview' : id;
    if (userRole === 'cashier' && !managerUnlocked && normalized !== 'pos') return;
    // Chuyển trang dạng "nhẹ": trang cũ vẫn hiện cho tới khi trang mới sẵn sàng (không nháy khung trống).
    startNav(() => navigate(`/${normalized}`));
  }, [navigate, userRole, managerUnlocked]);

  // Thanh tiến trình mảnh: chỉ hiện nếu chờ chuyển trang quá ~0,15 giây.
  const [showNavBar, setShowNavBar] = useState(false);
  useEffect(() => {
    if (!navPending) {
      setShowNavBar(false);
      return;
    }
    const t = window.setTimeout(() => setShowNavBar(true), 150);
    return () => window.clearTimeout(t);
  }, [navPending]);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/alerts');
      if (res.ok) setAlerts(await res.json());
    } catch {
      /* non-critical */
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
    // Re-check every 10 minutes
    const id = setInterval(fetchAlerts, 10 * 60 * 1000);
    return () => clearInterval(id);
  }, [fetchAlerts]);

  // AUDIT-002: Sync costMethod từ Supabase xuống localStorage ngay khi data load.
  // Đảm bảo getInventoryCostMethod() fallback đúng khi posInventorySettings chưa được propagate.
  useEffect(() => {
    const cm = data.posInventorySettings?.costMethod;
    if (cm === 'fixed' || cm === 'average') {
      localStorage.setItem(INVENTORY_COST_METHOD_STORAGE_KEY, cm);
    }
  }, [data.posInventorySettings?.costMethod]);

  // Dùng ref để listener không bị add/remove mỗi khi silentSync đổi reference
  const silentSyncRef = React.useRef(silentSync);
  useEffect(() => { silentSyncRef.current = silentSync; });
  useEffect(() => {
    const handleOnline = () => silentSyncRef.current();
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key >= '1' && e.key <= '9') {
        const index = parseInt(e.key) - 1;
        const allItems = SIDEBAR_SECTIONS.flatMap(s => s.items);
        if (allItems[index]) {
          handleSetActiveTab(allItems[index].id);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSetActiveTab]);

  const isSettingsTab = activeTab === 'settings';

  // Mục "hidden" (Marketing) chỉ hiện trên localhost — dùng chung cho cả menu ngang và menu dọc.
  const navSections = SIDEBAR_SECTIONS.filter(s => {
    if (!('hidden' in s && s.hidden)) return true;
    return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  });
  const useSidebarLayout = layoutMode === 'sidebar' && activeTab !== 'pos';

  // Bố cục mới, máy tính: chỉ trang Tổng quan còn dải trên cùng (lời chào + tìm kiếm); các trang khác thu về 0 cho khung nội dung cao bằng menu trái.
  const collapseTopBar = useSidebarLayout && !OVERVIEW_TAB_IDS.includes(activeTab);

  const isFixedViewportTab =
    activeTab === 'staff' ||
    activeTab === 'staff-ledger' ||
    activeTab === 'payroll' ||
    activeTab.startsWith('payroll-') ||
    activeTab === 'shopee-revenue' ||
    activeTab === 'delivery-partners' ||
    activeTab === 'shipping-orders' ||
    activeTab === 'shelf-map';

  return (
    <AuthGate>
    <div className="app-root flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--app-bg)' }}>
      {useSidebarLayout && (
        <AppSidebar
          sections={navSections}
          activeId={navActiveId(activeTab)}
          onSelect={handleSetActiveTab}
          brandName={brandProfile?.name}
          logoUrl={brandProfile?.logo || '/logo.png'}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={toggleSidebarCollapsed}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          isCloudConnected={isCloudConnected}
          isSyncing={isSyncing || isDraining}
          lastSyncTime={lastSyncTime}
          onRefresh={() => fetchData(true)}
          onSwitchToClassic={() => setLayoutMode('classic')}
          userName={userDisplayName}
          userRoleLabel={ROLE_LABEL[userRole] || userRole}
          onSignOut={() => signOut()}
          onOpenStyle={() => window.dispatchEvent(new Event(OPEN_STYLE_POPUP_EVENT))}
          alerts={alerts}
          syncErrors={syncErrors}
        />
      )}
    <div className="flex flex-col flex-1 min-w-0 h-screen overflow-hidden">
      <OfflineIndicator />
      {import.meta.env.DEV && <DevUpdateBanner />}
      <AnimatePresence initial={false}>
        {activeTab !== 'pos' && (
          <motion.div
            key="top-nav"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.12 }}
            className="shrink-0"
          >
            <TopNav
              sections={navSections}
              activeId={navActiveId(activeTab)}
              onSelect={(id: string) => handleSetActiveTab(id)}
              isCloudConnected={isCloudConnected}
              isSyncing={isSyncing || isDraining}
              syncErrors={syncErrors}
              lastSyncTime={lastSyncTime}
              onRefresh={() => fetchData(true)}
              onImportRefresh={() => fetchData(false, true)}
              alerts={alerts}
              pendingCount={pendingCount}
              offlinePendingCount={offlinePendingCount}
              onDrainOfflineQueue={drainQueue}
              activeThemeId={themeId}
              onThemeChange={setThemeId}
              onSignOut={() => signOut()}
              currentUserName={userDisplayName}
              currentUserRole={userRole}
              hideSectionNav={useSidebarLayout}
              onOpenMobileNav={() => setMobileNavOpen(true)}
              searchSlot={<GlobalSearch data={data} onNavigate={handleSetActiveTab} />}
              collapseOnDesktop={collapseTopBar}
              leftSlot={
                useSidebarLayout && OVERVIEW_TAB_IDS.includes(activeTab) ? (
                  <div id={TOPBAR_TITLE_SLOT_ID} className="min-w-0" />
                ) : undefined
              }
            />
          </motion.div>
        )}
      </AnimatePresence>
      {collapseTopBar && (
        <div className="hidden lg:block">
          <GlobalSearch floating data={data} onNavigate={handleSetActiveTab} />
        </div>
      )}
      <main
        className={`relative ${
          activeTab === 'pos' || isFixedViewportTab
            ? `flex-1 flex flex-col overflow-hidden min-h-0 px-4 ${activeTab === 'pos' ? 'md:px-0' : 'md:px-8'}`
            : isSettingsTab
              ? 'flex-1 flex flex-col overflow-hidden min-h-0'
              : 'flex-1 overflow-y-auto no-scrollbar px-4 md:px-8'
        }`}
        style={
          activeTab === 'pos' || isFixedViewportTab || isSettingsTab
            ? {
                flex: '1 1 0',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                minHeight: 0,
              }
            : { flex: '1 1 0', overflowY: 'auto' }
        }
      >
        {isSettingsTab ? (
          <Suspense fallback={null}>
            <SettingsCenter
              onNavigate={handleSetActiveTab}
              userRole={userRole}
              employees={data.employees || []}
              activeThemeId={themeId}
              onThemeChange={setThemeId}
              customization={customization}
              onCustomizationChange={updateCustomization}
              onCustomizationReset={resetCustomization}
              isCloudConnected={isCloudConnected}
              isSyncing={isSyncing || isDraining}
              syncErrors={syncErrors}
              lastSyncTime={lastSyncTime}
              pendingCount={pendingCount}
              offlinePendingCount={offlinePendingCount}
              onRefresh={() => fetchData(true)}
              onImportRefresh={() => fetchData(false, true)}
              onDrainOfflineQueue={drainQueue}
              brandProfile={brandProfile}
              onUpdateBrand={setBrandProfile}
              products={data.posProducts || []}
              paymentSettings={data.posPaymentSettings}
              onUpdatePaymentSettings={settings => updateData('posPaymentSettings', settings)}
              inventorySettings={data.posInventorySettings}
              onUpdateInventorySettings={settings => updateData('posInventorySettings', settings)}
              shelfAssignments={data.shelfAssignments}
              onUpdateShelfAssignments={next => updateData('shelfAssignments', next)}
            />
          </Suspense>
        ) : (
          <MainContent
            activeTab={activeTab}
            setActiveTab={handleSetActiveTab}
            data={data}
            brandProfile={brandProfile}
            setBrandProfile={setBrandProfile}
            showResigned={showResigned}
            setShowResigned={setShowResigned}
            diagnosisRange={diagnosisRange}
            setDiagnosisRange={setDiagnosisRange}
            diagStartDate={diagStartDate}
            setDiagStartDate={setDiagStartDate}
            diagEndDate={diagEndDate}
            setDiagEndDate={setDiagEndDate}
            suggestedFocusProducts={suggestedFocusProducts}
            breakEvenAnalysis={breakEvenAnalysis}
            isSyncing={isSyncing}
            updateData={updateData}
            updateSurgical={updateSurgical}
            applyRevenueDelta={applyRevenueDelta}
            applyLocalOnly={applyLocalOnly}
            applyRevenueDeltaLocal={applyRevenueDeltaLocal}
            deletePosOrderTx={deletePosOrderTx}
            cancelPosReturnTx={cancelPosReturnTx}
            editPosOrderTx={editPosOrderTx}
            placePosOrderTx={placePosOrderTx}
            pushBatch={pushBatch}
            loadInventoryOut={loadInventoryOut}
            offlinePendingCount={offlinePendingCount}
            offlineOrderPendingCount={offlineOrderPendingCount}
            isDraining={isDraining}
            onDrainOfflineQueue={drainQueue}
            isDataReady={isDataReady}
            onRefreshData={() => fetchData(true)}
            userRole={userRole}
            activeThemeId={themeId}
            onThemeChange={setThemeId}
            alerts={alerts}
            onManagerUnlocked={() => {
              setManagerUnlocked(true);
              navigate('/overview');
            }}
          />
        )}
      </main>
    </div>
      {showNavBar && <div className="nav-progress" role="progressbar" aria-label="Đang chuyển trang" />}
      <BotProgressBar />
      <FloatingCFOChat data={data} messages={chatMessages} setMessages={setChatMessages} />
    </div>
    </AuthGate>
  );
};

export default App;
