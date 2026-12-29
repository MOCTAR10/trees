import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  InteractionManager,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppFonts } from './src/design/fonts';
import { finishBoot, installErrorReporting, markBoot } from './src/utils/diagnostics';

installErrorReporting();
import { useServerStatus } from './src/utils/useServerStatus';
import { CompanyForestIcon } from './src/design/MinistryIcons';
import { ThemeProvider, useTheme } from './src/design/ThemeProvider';
import { EmptyState } from './src/design/ui';
import { fr } from './src/i18n/fr';
import { colors, spacing, type } from './src/theme';
import { sharePdf, exportPlanPdf, exportReportPdf } from './src/pdf';
import { acceptProjectInvitation, AuthUser, companyProfile, declineProjectInvitation, getHomeSummary, getMe, HomeSummary, InboxItem, InboxQueueKey, joinProject, pingGateway, processScanV1, processScanV2, ScanTarget, setUnauthorizedHandler, V1Report, V2Response } from './src/api/client';
import type { CaptureResult } from './src/screens/CaptureScreen';
import CompanyScreen from './src/screens/CompanyScreen';
import GlossaryScreen from './src/screens/GlossaryScreen';
import AboutScreen from './src/screens/AboutScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import HomeScreen from './src/screens/HomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import ReportScreen from './src/screens/ReportScreen';
import BottomNav from './src/components/BottomNav';
import DesktopFrame, { SideGroup, SideSection, useDesktop } from './src/web/DesktopFrame';
import { useAppUpdate } from './src/utils/useAppUpdate';
import { COMPANY_GROUPS, CompanyTab, groupOf } from './src/components/CompanyNav';
import { Axe, House, Recycle, ShieldCheck, Wallet } from 'lucide-react-native';
import WebFieldNotice from './src/web/WebFieldNotice';
import ErrorBoundary from './src/components/ErrorBoundary';
import LoadingScreen from './src/components/LoadingScreen';
import RouteLoader from './src/components/RouteLoader';
import RoleHeader, { HeaderCoords } from './src/components/RoleHeader';
import UpdateBanner from './src/components/UpdateBanner';
import SpeciesScreen from './src/screens/SpeciesScreen';
import SpeciesDetailScreen from './src/screens/SpeciesDetailScreen';

// Heavy native modules (camera, maps) load only when first opened,
// keeping cold start fast.
const CaptureScreen = React.lazy(() => import('./src/screens/CaptureScreen'));
const PlantScanScreen = React.lazy(() => import('./src/screens/PlantScanScreen'));
const MapScreen = React.lazy(() => import('./src/screens/MapScreen'));
const ValorizationScreen = React.lazy(() => import('./src/screens/ValorizationScreen'));
const ProjectDetailScreen = React.lazy(() => import('./src/screens/ProjectDetailScreen'));
const AacFieldScreen = React.lazy(() => import('./src/screens/AacFieldScreen'));
import CreateProjectScreen from './src/screens/CreateProjectScreen';
import ProjetsScreen from './src/screens/ProjetsScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import { accountTitle } from './src/components/AccountPage';
import MinistryHomeScreen from './src/screens/ministry/MinistryHomeScreen';
import InboxScreen, { InboxView } from './src/screens/ministry/InboxScreen';
import OrganisationsScreen from './src/screens/ministry/OrganisationsScreen';
import OrganisationScreen from './src/screens/ministry/OrganisationScreen';
import { useInboxBadges } from './src/web/useInboxBadges';
import MenuScreen, { MENU_GROUPS } from './src/screens/ministry/MenuScreen';
import TitleScreen from './src/screens/ministry/TitleScreen';
import DomainScreen from './src/screens/ministry/DomainScreen';
import DecisionFlow from './src/screens/ministry/DecisionFlow';
import CustodyScreen from './src/screens/CustodyScreen';
import { DocumentFilters, NO_DOCUMENT_FILTER } from './src/screens/ministry/DocumentsScreen';
import { CertificationFilters, NO_CERTIFICATION_FILTER } from './src/screens/ministry/CertificationsScreen';
import type { FiscalTab } from './src/screens/ministry/FiscalScreen';
import type { DomainFilter, DomainKey } from './src/screens/ministry/shared';
import { applySession, clearSession, loadSession, saveSession, Session } from './src/storage/session';
import { clearScans, deleteScan, loadScans, newScanId, saveScan, StoredScan, updateScanValorization } from './src/storage/history';
import { flushFellings, loadFellings } from './src/storage/fellings';
import { copyToOutbox, enqueue, flushQueue, isNetworkError, loadQueue } from './src/storage/queue';
import { bindCatalogueLifecycle, ensureCatalogue } from './src/storage/catalogueStore';

type Phase =
  | 'home'
  | 'analyzing'
  | 'report'
  | 'valorizing'
  | 'valorization'
  | 'error'
  | 'history'
  | 'species'
  | 'speciesDetail'
  | 'map'
  | 'profile'
  | 'projects'
  | 'projectDetail'
  | 'projectCreate'
  | 'capture'
  | 'aac'
  | 'inbox'
  | 'orgs'
  | 'menu'
  | 'domain'
  | 'decision'
  | 'custody'
  | 'organisation'
  | 'title'
  | 'glossary'
  | 'about'
  | 'plant';

const TAB_PHASES: Phase[] = ['home', 'species', 'map', 'history', 'inbox', 'orgs', 'menu'];
const DESIGNED_PHASES: Phase[] = ['report', 'profile', 'valorization', 'analyzing', 'valorizing', 'error', 'capture', 'aac', 'domain', 'decision', 'custody', 'organisation', 'title', 'glossary', 'about', 'plant'];


function Shell({ band, children }: { band: boolean; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: band ? t.c.forest : colors.background }]}
    >
      <StatusBar style="light" />
      <View style={[styles.body, { backgroundColor: band ? t.c.bg : colors.background }]}>{children}</View>
    </SafeAreaView>
  );
}

function BottomInset({ kind }: { kind: 'nav' | 'page' | 'band' | 'legacy' }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const bg = kind === 'nav' ? t.c.surface : kind === 'page' ? t.c.bg : kind === 'band' ? t.c.forest : colors.background;
  return <View style={{ height: insets.bottom, backgroundColor: bg }} />;
}

export default function App() {
  const fontsReady = useAppFonts();
  useEffect(() => {
    if (fontsReady) markBoot('fonts');
  }, [fontsReady]);
  const desktop = useDesktop();
  const appUpdate = useAppUpdate();
  const [companyTab, setCompanyTab] = useState<CompanyTab>('accueil');
  const [phase, setPhase] = useState<Phase>("home");
  const [valorization, setValorization] = useState<V2Response | null>(null);
  const [report, setReport] = useState<V1Report | null>(null);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const [selectedSpecies, setSelectedSpecies] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<number | null>(null);
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [busyProjectId, setBusyProjectId] = useState<number | null>(null);
  const [scanProject, setScanProject] = useState<ScanTarget | null>(null);
  const [aacId, setAacId] = useState<number | null>(null);
  const [scanTree, setScanTree] = useState<{ code: string; label: string } | null>(null);
  const [projectReturn, setProjectReturn] = useState<Phase>("home");
  const [inboxType, setInboxType] = useState<InboxQueueKey | null>(null);
  const [decisionItem, setDecisionItem] = useState<{ type: InboxQueueKey; id: number } | null>(null);
  const [decisionQueue, setDecisionQueue] = useState<InboxItem[]>([]);
  const inboxView = useRef<InboxView | null>(null);
  const [orgProvince, setOrgProvince] = useState<string | null>(null);
  const [domainKey, setDomainKey] = useState<DomainKey>("titres");
  const [domainFilter, setDomainFilter] = useState<DomainFilter>({});
  const [inboxSoon, setInboxSoon] = useState(false);
  const [documentFilters, setDocumentFilters] = useState<DocumentFilters>(NO_DOCUMENT_FILTER);
  const [fiscalTab, setFiscalTab] = useState<FiscalTab>("dues");
  const [certificationFilters, setCertificationFilters] = useState<CertificationFilters>(NO_CERTIFICATION_FILTER);
  const [domainReturn, setDomainReturn] = useState<Phase>("menu");
  const [orgId, setOrgId] = useState<number | null>(null);
  const [orgReturn, setOrgReturn] = useState<Phase>("orgs");
  const [titleId, setTitleId] = useState<number | null>(null);
  const [titleReturn, setTitleReturn] = useState<Phase>("domain");
  const [decisionReturn, setDecisionReturn] = useState<Phase>("inbox");
  const [historyReturn, setHistoryReturn] = useState(false);
  const [scans, setScans] = useState<StoredScan[]>([]);
  const [queueCount, setQueueCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState<"report" | "plan" | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const badges = useInboxBadges(desktop && user?.role === "admin", phase);
  const [orgName, setOrgName] = useState<string | null>(null);
  const [headerCoords, setHeaderCoords] = useState<HeaderCoords | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  useEffect(() => {
    if (!bootstrapping) markBoot('session');
    if (!bootstrapping && fontsReady) finishBoot('ready');
  }, [bootstrapping, fontsReady]);
  const [isPending, startTransition] = React.useTransition();

  const requestPhase = useCallback((next: Phase) => {
    startTransition(() => setPhase(next));
  }, []);

  const resolveOrg = useCallback(async (u: AuthUser) => {
    try {
      if (u.role === "company" || u.role === "operator") {
        const p = await companyProfile();
        setOrgName(p.organization);
      } else {
        setOrgName(null);
      }
    } catch {
      setOrgName(null);
    }
  }, []);

  useEffect(() => {
    // When any authenticated call returns 401 the stored token is no longer
    // valid (expired/revoked). Drop the session so the user returns to login
    // rather than seeing stale cached data while every request silently fails.
    setUnauthorizedHandler(() => {
      applySession(null);
      void clearSession();
      setUser(null);
      setOrgName(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const failsafe = setTimeout(() => {
      if (!cancelled) setBootstrapping(false);
    }, 10000);
    const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
      Promise.race([
        promise,
        new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
      ]);
    (async () => {
      const [online, session] = await Promise.all([
        withTimeout(pingGateway(), 4000, false),
        withTimeout(loadSession(), 2500, null),
      ]);
      if (cancelled) return;
      if (!session) {
        setBootstrapping(false);
        return;
      }
      applySession(session);
      if (!online) {
        setUser(session.user);
        setBootstrapping(false);
        return;
      }
      try {
        const me = await Promise.race([
          getMe(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("session timeout")), 4000),
          ),
        ]);
        if (cancelled) return;
        setUser(me);
        void resolveOrg(me);
      } catch {
        if (cancelled) return;
        applySession(null);
        await clearSession();
        setUser(null);
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    })().finally(() => clearTimeout(failsafe));
    return () => {
      cancelled = true;
      clearTimeout(failsafe);
    };
  }, [resolveOrg]);

  useEffect(() => {
    if (!user) return;
    const unbind = bindCatalogueLifecycle();
    void ensureCatalogue();
    const task = InteractionManager.runAfterInteractions(() => {
      void import('./src/screens/CaptureScreen');
      void import('./src/screens/MapScreen');
      void import('./src/screens/ValorizationScreen');
      void import('./src/screens/ProjectDetailScreen');
      void import('./src/screens/AacFieldScreen');
    });
    return () => {
      task.cancel();
      unbind();
    };
  }, [user]);

  useEffect(() => {
    if (!user) {
      setHeaderCoords(null);
      return;
    }
    let subscription: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled || status !== "granted") return;
        try {
          const last = await Location.getLastKnownPositionAsync();
          if (!cancelled && last) {
            setHeaderCoords({ latitude: last.coords.latitude, longitude: last.coords.longitude });
          }
        } catch {
          // Fall through to the live watcher.
        }
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 25 },
          (pos) => {
            setHeaderCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
          },
        );
      } catch {
        // Row falls back to the "locating" label.
      }
    })();
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [user]);

  const handleLogin = useCallback(async (session: Session) => {
    applySession(session);
    await saveSession(session);
    setUser(session.user);
    void resolveOrg(session.user);
  }, [resolveOrg]);

  const handleLogout = useCallback(async () => {
    applySession(null);
    await clearSession();
    setUser(null);
    setOrgName(null);
    setSummary(null);
    inboxView.current = null;
    setPhase("home");
  }, []);

  const refreshSummary = useCallback(async () => {
    try {
      setSummary(await getHomeSummary());
    } catch {
      // Offline: the Accueil falls back to what the phone knows.
    }
  }, []);

  useEffect(() => {
    if (user?.role === "operator" && phase === "home") void refreshSummary();
  }, [user?.role, phase, refreshSummary]);

  const projectAction = useCallback(
    async (id: number, action: (projectId: number) => Promise<unknown>) => {
      setBusyProjectId(id);
      try {
        await action(id);
        await refreshSummary();
      } catch (err) {
        console.error("project action failed", err);
        Alert.alert(fr.appTitle, fr.home.joinError);
      } finally {
        setBusyProjectId(null);
      }
    },
    [refreshSummary],
  );

  const startProjectScan = useCallback(
    (project: ScanTarget) => {
      setScanProject(project);
      requestPhase("capture");
    },
    [requestPhase],
  );

  const handleUserUpdate = useCallback(async (next: AuthUser) => {
    setUser(next);
    const session = await loadSession();
    if (session) await saveSession({ ...session, user: next });
  }, []);

  const handleNewToken = useCallback(async (token: string) => {
    const session = await loadSession();
    if (!session) return;
    applySession({ ...session, token });
    await saveSession({ ...session, token });
  }, []);

  const refreshScans = useCallback(async () => {
    setScans(await loadScans());
  }, []);

  const refreshQueue = useCallback(async () => {
    setQueueCount((await loadQueue()).length + (await loadFellings()).length);
  }, []);

  const mountedRef = useRef(false);

  useEffect(() => {
    if (user) {
      setPhase("home");
    }
  }, [user?.role]);

  const syncingRef = useRef(false);
  const syncQueue = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      // Fail fast offline instead of burning a timeout per queued item.
      if (!(await pingGateway())) {
        return;
      }
      await flushFellings();
      const { synced } = await flushQueue({
        onV1Success: async (entry, report) => {
          await saveScan({
            id: entry.scan_id,
            created_at: entry.created_at,
            latitude: entry.latitude,
            longitude: entry.longitude,
            report,
            valorization: null,
          });
        },
        onV2Success: async (entry, v2) => {
          if (entry.scan_id) await updateScanValorization(entry.scan_id, v2);
        },
      });
      if (synced > 0) {
        Alert.alert(fr.home.syncDoneTitle, fr.home.syncDoneMsg(synced));
      }
    } catch (err) {
      console.error("queue sync failed", err);
    } finally {
      await refreshScans();
      await refreshQueue();
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [refreshScans, refreshQueue]);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      syncQueue();
    }
  }, [syncQueue]);

  const { status: serverStatus } = useServerStatus(!!user, () => {
    void syncQueue();
    void refreshSummary();
  });

  const goHome = useCallback(() => {
    setScanProject(null);
    setScanTree(null);
    setReport(null);
    setValorization(null);
    setCoords(null);
    setActiveScanId(null);
    setHistoryReturn(false);
    setExporting(null);
    startTransition(() => setPhase("home"));
  }, []);

  /** After a scan asked from the tree about to be cut: back to that tree. */
  const leaveScan = () => {
    if (!scanTree) {
      goHome();
      return;
    }
    setReport(null);
    setCoords(null);
    setActiveScanId(null);
    requestPhase("custody");
  };

  const goHistory = useCallback(() => {
    refreshScans();
    startTransition(() => setPhase("history"));
  }, [refreshScans]);

  const handleCaptured = async (capture: CaptureResult) => {
    const scannedAt = new Date().toISOString();
    setPhase("analyzing");
    const scanId = newScanId();
    setActiveScanId(scanId);
    setCoords({ latitude: capture.latitude, longitude: capture.longitude });
    setHistoryReturn(false);
    try {
      const v1 = await processScanV1({ ...capture, scannedAt });
      setReport(v1);
      await saveScan({
        id: scanId,
        created_at: new Date().toISOString(),
        latitude: capture.latitude,
        longitude: capture.longitude,
        report: v1,
        valorization: null,
      });
      refreshScans();
      setPhase("report");
    } catch (err) {
      console.error("V1 failed", err);
      if (isNetworkError(err)) {
        try {
          const shots = await Promise.all(
            capture.shots.map(async (shot) => ({
              ...shot,
              image: await copyToOutbox(shot.image.uri, shot.image.name),
            })),
          );
          await enqueue({
            kind: "v1",
            id: scanId,
            scan_id: scanId,
            created_at: scannedAt,
            latitude: capture.latitude,
            longitude: capture.longitude,
            ar_depth_m: capture.arDepthM,
            measurements: {
              circumferenceCm: capture.circumferenceCm,
              caliperDbhCm: capture.caliperDbhCm,
              measuredHeightM: capture.measuredHeightM,
              heightSource: capture.heightSource,
              treeCode: capture.treeCode,
              treeNumber: capture.treeNumber,
              depthSource: capture.depthSource,
              edgeLeft: capture.edgeLeft,
              edgeRight: capture.edgeRight,
              projectId: capture.projectId,
              aacId: capture.aacId,
            },
            shots,
          });
          refreshQueue();
        } catch (copyErr) {
          console.error("offline enqueue failed", copyErr);
        }
        Alert.alert(fr.appTitle, fr.report.offlineQueued);
        leaveScan();
        return;
      }
      setPhase("error");
    }
  };

  const handleValorize = async () => {
    if (!report?.species_scientific_name || !report.measured_dbh_cm || !coords) {
      setPhase("error");
      return;
    }
    setPhase("valorizing");
    try {
      const v2 = await processScanV2({
        species_scientific_name: report.species_scientific_name,
        measured_dbh_cm: report.measured_dbh_cm,
        latitude: coords.latitude,
        longitude: coords.longitude,
        canopy_density_fcd: report.canopy_density_fcd ?? undefined,
      });
      setValorization(v2);
      if (activeScanId) await updateScanValorization(activeScanId, v2);
      refreshScans();
      setPhase("valorization");
    } catch (err) {
      console.error("V2 failed", err);
      if (isNetworkError(err)) {
        try {
          await enqueue({
            kind: "v2",
            id: newScanId(),
            scan_id: activeScanId,
            created_at: new Date().toISOString(),
            payload: {
              species_scientific_name: report.species_scientific_name,
              measured_dbh_cm: report.measured_dbh_cm,
              latitude: coords.latitude,
              longitude: coords.longitude,
              canopy_density_fcd: report.canopy_density_fcd ?? undefined,
            },
          });
          refreshQueue();
        } catch (queueErr) {
          console.error("offline v2 enqueue failed", queueErr);
        }
        Alert.alert(fr.appTitle, fr.valorization.offlineQueued);
        return;
      }
      setPhase("error");
    }
  };

  const openScan = (scan: StoredScan) => {
    setReport(scan.report);
    setValorization(scan.valorization);
    setCoords({ latitude: scan.latitude, longitude: scan.longitude });
    setActiveScanId(null);
    setHistoryReturn(true);
    setPhase("report");
  };

  const handleDelete = async (id: string) => {
    await deleteScan(id);
    refreshScans();
  };

  const handleClear = async () => {
    await clearScans();
    refreshScans();
  };

  const exportReport = async () => {
    if (!report) return;
    setExporting("report");
    try {
      const uri = await exportReportPdf(report);
      await sharePdf(uri);
    } catch (err) {
      console.error("PDF report export failed", err);
      Alert.alert(fr.report.error);
    } finally {
      setExporting(null);
    }
  };

  const exportPlan = async () => {
    if (!valorization) return;
    setExporting("plan");
    try {
      const uri = await exportPlanPdf(valorization);
      await sharePdf(uri);
    } catch (err) {
      console.error("PDF plan export failed", err);
      Alert.alert(fr.valorization.error);
    } finally {
      setExporting(null);
    }
  };

  const returnTarget = () => (historyReturn ? goHistory() : goHome());

  const handleTabChange = useCallback((key: string) => {
    setScanTree(null);
    setInboxType(null);
    setInboxSoon(false);
    inboxView.current = null;
    setOrgProvince(null);
    if (key === "identify") {
      startTransition(() => setPhase("capture"));
      return;
    }
    startTransition(() => setPhase(key as Phase));
  }, []);

  if (bootstrapping || !fontsReady) {
    return <LoadingScreen message={fr.common.starting} />;
  }

  if (!user) {
    return (
      <SafeAreaProvider>
        <ThemeProvider>
          <Shell band>
            <ErrorBoundary>
              <LoginScreen onLogin={handleLogin} />
            </ErrorBoundary>
          </Shell>
          <BottomInset kind="page" />
        </ThemeProvider>
      </SafeAreaProvider>
    );
  }

  if (Platform.OS === "web" && user.role === "operator") {
    // Field work stays on the phone: live photo, GPS and time at the tree (decision 16).
    return <WebFieldNotice role={user.role} onLogout={handleLogout} />;
  }

  const roleLabel = fr.roles[user.role] ?? user.role;
  // Server-resolved company name wins; while offline (or for
  // admins) fall back to the display name minus any role-word repeat.
  const headerOrg = orgName ?? (() => {
    const name = user.display_name?.trim();
    if (!name) return null;
    const lower = name.toLowerCase();
    const role = roleLabel.toLowerCase();
    if (lower === role) return null;
    if (lower.startsWith(role)) {
      const next = name.slice(roleLabel.length);
      if (/^[\s·\-–:,(]/.test(next)) {
        return next.replace(/^[\s·\-–:,(]+/, "").trim() || null;
      }
    }
    return name;
  })();
  const isTab = TAB_PHASES.includes(phase);
  const designed = isTab || DESIGNED_PHASES.includes(phase);
  // Desktop web: the side menu stays on sub-pages, with their parent area highlighted.
  const DESKTOP_PARENT: Partial<Record<Phase, Phase>> = { decision: decisionReturn === 'inbox' ? 'inbox' : decisionReturn === 'organisation' ? 'orgs' : 'domain', title: 'domain', organisation: 'orgs', domain: domainReturn, profile: 'menu', glossary: 'menu', about: 'menu' };
  const onAccount = phase === 'profile' || phase === 'glossary' || phase === 'about';
  const desktopFrame = desktop && (isTab || phase in DESKTOP_PARENT);
  const onTitle = phase === 'title' || (phase === 'decision' && decisionReturn === 'title');
  const onDocument = phase === 'decision' && decisionReturn === 'domain';
  const sideDomain: DomainKey | null = onTitle ? 'titres' : phase === 'domain' || onDocument ? domainKey : null;
  const desktopActive = user.role === 'admin' && sideDomain ? 'domain' : (DESKTOP_PARENT[phase] ?? phase);
  const COMPANY_ICONS = { accueil: House, exploitation: Axe, conformite: ShieldCheck, finances: Wallet, circulaire: Recycle };
  const companySections: SideSection[] | undefined =
    user.role === 'company'
      ? COMPANY_GROUPS.map((g) => ({
          key: g.key,
          label: fr.companySpace.groups[g.key],
          icon: COMPANY_ICONS[g.key as keyof typeof COMPANY_ICONS] ?? House,
          active: phase === 'home' && groupOf(companyTab) === g.key,
          onPress: () => {
            setCompanyTab(g.tabs[0]);
            handleTabChange('home');
          },
        }))
      : undefined;

  const ministryGroups: SideGroup[] | undefined =
    user.role === 'admin'
      ? MENU_GROUPS.map((g) => ({
          key: g.key,
          title: fr.ministry.menuGroups[g.key] ?? g.key,
          items: [
            ...(g.key === 'acteurs'
              ? [{ key: 'orgs', label: fr.ministry.orgsTitle, icon: CompanyForestIcon, active: desktopActive === 'orgs', onPress: () => handleTabChange('orgs') }]
              : []),
            ...g.items.map(({ key, icon }) => ({
              key,
              label: fr.ministry.domains[key],
              icon,
              active: sideDomain === key,
              onPress: () => openDomain(key, 'home'),
            })),
          ],
        }))
      : undefined;

  const openDomain = (key: DomainKey, from: Phase, filter: DomainFilter = {}) => {
    setDomainKey(key);
    setDomainFilter(filter);
    setDocumentFilters(filter.documents ?? NO_DOCUMENT_FILTER);
    setCertificationFilters(NO_CERTIFICATION_FILTER);
    setFiscalTab("dues");
    setDomainReturn(from);
    requestPhase("domain");
  };

  /** A title and its holder lead to each other: going back never loops between them. */
  const openTitle = (id: number, from: Phase) => {
    setTitleId(id);
    if (!(from === "organisation" && orgReturn === "title")) setTitleReturn(from);
    requestPhase("title");
  };
  const openOrganisation = (id: number, from: Phase) => {
    setOrgId(id);
    if (!(from === "title" && titleReturn === "organisation")) setOrgReturn(from);
    requestPhase("organisation");
  };

  const renderHome = () => {
    switch (user.role) {
      case "operator":
        return (
          <HomeScreen
            scanCount={scans.length}
            pendingCount={queueCount}
            syncing={syncing}
            onNew={() => {
              setScanProject(null);
              requestPhase("capture");
            }}
            onHistory={goHistory}
            onSync={syncQueue}
            scans={scans}
            firstName={user.first_name}
            matricule={user.matricule}
            onOpenScan={openScan}
            summary={summary}
            busyProjectId={busyProjectId}
            onScanForProject={(p) => {
              setScanProject(p);
              requestPhase("capture");
            }}
            onOpenAac={(id) => {
              setAacId(id);
              requestPhase("aac");
            }}
            onScanInAac={(a) => startProjectScan({ id: a.id, title: a.label, aac: true })}
            onJoinProject={(id) => void projectAction(id, joinProject)}
            onAcceptInvitation={(id) => void projectAction(id, acceptProjectInvitation)}
            onDeclineInvitation={(id) => void projectAction(id, declineProjectInvitation)}
            onOpenProjects={() => requestPhase("projects")}
            onOpenCustody={user.company_id != null || user.organization_id != null ? () => requestPhase("custody") : undefined}
            onOpenProfile={() => requestPhase("profile")}
            onOpenProject={(p) => {
              setSelectedProject(p.id);
              setProjectReturn("home");
              requestPhase("projectDetail");
            }}
          />
        );
      case "company":
        return (
          <CompanyScreen
            user={user}
            onLogout={handleLogout}
            showHeader={false}
            tab={companyTab}
            onTabChange={setCompanyTab}
            desktop={desktop}
          />
        );
      default:
        return (
          <MinistryHomeScreen
            firstName={user.first_name}
            onOpenInbox={(type, soon) => {
              inboxView.current = null;
              setInboxType(type ?? null);
              setInboxSoon(!!soon);
              requestPhase("inbox");
            }}
            onOpenOrgs={(province) => {
              setOrgProvince(province ?? null);
              requestPhase("orgs");
            }}
            onOpenDomain={(key, filter) => openDomain(key, "home", filter)}
          />
        );
    }
  };

  return (
    <SafeAreaProvider>
      <ThemeProvider>
      <Shell band={designed}>
        <ErrorBoundary onHome={goHome}>
        <DesktopFrame
          enabled={desktopFrame}
          sections={companySections}
          sectionsTitle={user.role === 'company' ? fr.web.companySpace : undefined}
          tabsTitle={ministryGroups ? fr.ministry.menuPilot : undefined}
          earthRanger={user.role === 'admin'}
          groups={ministryGroups}
          hiddenTabs={ministryGroups ? ['menu', 'orgs'] : undefined}
          contours={user.role === 'admin'}
          user={user}
          active={desktopActive}
          badges={badges}
          roleLabel={roleLabel}
          orgName={headerOrg}
          online={serverStatus !== "offline"}
          page={onAccount ? { eyebrow: fr.profile.account, title: accountTitle(phase) } : undefined}
          showTopTabs={phase === 'home' || phase === 'domain' || onAccount}
          onChange={handleTabChange}
          onLogout={handleLogout}
          onOpenProfile={() => requestPhase("profile")}
        >
        {isTab && !desktop && (
          <RoleHeader
            title={fr.appTitle}
            roleLabel={roleLabel}
            role={user.role}
            orgName={headerOrg}
            coords={headerCoords}
            connection={serverStatus}
            pending={queueCount}
            onOpenProfile={() => requestPhase("profile")}
            onOpenProjects={() => requestPhase("projects")}
            footer={<UpdateBanner ready={appUpdate.ready} onInstall={() => void appUpdate.install()} />}
          />
        )}
        {isPending && (
          <View style={styles.pendingBar} accessibilityRole="progressbar" accessibilityLabel={fr.common.switchingTab}>
            <View style={styles.pendingFill} />
          </View>
        )}

      {/* Keep main tabs mounted so catalogue / home / history stay warm in memory. */}
      <View
        style={[styles.tabPage, phase !== "home" && styles.tabHidden]}
        pointerEvents={phase === "home" ? "auto" : "none"}
      >
        {renderHome()}
      </View>
      <View
        style={[
          styles.tabPage,
          phase !== "species" && phase !== "speciesDetail" && styles.tabHidden,
        ]}
        pointerEvents={phase === "species" || phase === "speciesDetail" ? "auto" : "none"}
      >
        <SpeciesScreen
          onOpenSpecies={(s) => {
            setSelectedSpecies(s.scientific_name);
            requestPhase("speciesDetail");
          }}
        />
        {phase === "speciesDetail" && selectedSpecies ? (
          <View style={styles.overlay}>
            <SpeciesDetailScreen name={selectedSpecies} onBack={() => requestPhase("species")} />
          </View>
        ) : null}
      </View>
      <View
        style={[styles.tabPage, phase !== "history" && styles.tabHidden]}
        pointerEvents={phase === "history" ? "auto" : "none"}
      >
        <HistoryScreen
          scans={scans}
          onOpen={openScan}
          onDelete={handleDelete}
          onClear={handleClear}
        />
      </View>
      {phase === "inbox" && (
        <InboxScreen
          view={inboxView}
          initialType={inboxType}
          initialSoon={inboxSoon}
          onOpenDomain={(key) => openDomain(key, "inbox")}
          onOpenItem={(type, id, queue) => {
            setDecisionItem({ type, id });
            setDecisionQueue(queue);
            setDecisionReturn("inbox");
            setPhase("decision");
          }}
        />
      )}
      {phase === "orgs" && (
        <OrganisationsScreen
          initialProvince={orgProvince}
          onOpen={(org) => {
            openOrganisation(org.id, "orgs");
          }}
          onCreated={(id) => openOrganisation(id, "orgs")}
        />
      )}
      {phase === "menu" && <MenuScreen onOpen={(key) => openDomain(key, "menu")} onLogout={handleLogout} />}
      {phase === "custody" && (
        <CustodyScreen
          onBack={goHome}
          initialCode={scanTree?.code}
          onScan={(tree) => {
            setScanTree(tree);
            requestPhase("capture");
          }}
        />
      )}
      {phase === "decision" && decisionItem && (
        <DecisionFlow
          start={decisionItem}
          queue={decisionQueue}
          onBack={() => (decisionReturn === 'inbox' ? setPhase('inbox') : requestPhase(decisionReturn))}
          onDecided={(done) => {
            const view = inboxView.current;
            if (view) inboxView.current = { ...view, items: view.items.filter((i) => i.type !== done.type || i.id !== done.id) };
          }}
        />
      )}
      {phase === "domain" && (
        <DomainScreen
          domain={domainKey}
          filter={domainFilter}
          onBack={() => requestPhase(domainReturn)}
          onOpenOrganisation={(id) => openOrganisation(id, "domain")}
          onOpenTitle={(id) => openTitle(id, "domain")}
          documentFilters={documentFilters}
          onDocumentFilters={setDocumentFilters}
          onOpenDocument={(id) => {
            setDecisionItem({ type: "documents", id });
            setDecisionQueue([]);
            setDecisionReturn("domain");
            requestPhase("decision");
          }}
          fiscalTab={fiscalTab}
          onFiscalTab={setFiscalTab}
          certificationFilters={certificationFilters}
          onCertificationFilters={setCertificationFilters}
          onOpenCertification={(id) => {
            setDecisionItem({ type: "certifications", id });
            setDecisionQueue([]);
            setDecisionReturn("domain");
            requestPhase("decision");
          }}
        />
      )}
      {phase === "title" && titleId != null && (
        <TitleScreen
          id={titleId}
          onBack={() => requestPhase(titleReturn)}
          onOpenItem={(type, id) => {
            setDecisionItem({ type, id });
            setDecisionQueue([]);
            setDecisionReturn("title");
            requestPhase("decision");
          }}
          onOpenOrganisation={(id) => openOrganisation(id, "title")}
        />
      )}
      {phase === "organisation" && orgId != null && (
        <OrganisationScreen
          id={orgId}
          onBack={() => requestPhase(orgReturn)}
          onOpenTitle={(id) => openTitle(id, "organisation")}
          onOpenItem={(type, id, queue) => {
            setDecisionItem({ type, id });
            setDecisionQueue(queue);
            setDecisionReturn("organisation");
            requestPhase("decision");
          }}
        />
      )}
      {phase === "map" && (
        <Suspense fallback={<RouteLoader message={fr.common.openingMap} />}>
          <MapScreen
            role={user.role}
          />
        </Suspense>
      )}
      {phase === "projects" && user && (
        <ProjetsScreen
          user={user}
          onOpenProject={(p) => {
            setSelectedProject(p.id);
            setProjectReturn("projects");
            requestPhase("projectDetail");
          }}
          onCreateProject={() => requestPhase("projectCreate")}
          onBack={goHome}
          onScan={Platform.OS === "web" ? undefined : startProjectScan}
        />
      )}
      {phase === "projectDetail" && selectedProject && user && (
        <Suspense fallback={<RouteLoader message={fr.common.openingProject} />}>
          <ProjectDetailScreen
            id={selectedProject}
            user={user}
            onBack={() => {
              if (projectReturn === "home") void refreshSummary();
              requestPhase(projectReturn);
            }}
            onScan={Platform.OS === "web" ? undefined : startProjectScan}
          />
        </Suspense>
      )}
      {phase === "aac" && aacId != null && (
        <Suspense fallback={<RouteLoader message={fr.common.openingProject} />}>
          <AacFieldScreen
            id={aacId}
            onBack={() => {
              void refreshSummary();
              requestPhase("home");
            }}
            onScan={startProjectScan}
          />
        </Suspense>
      )}
      {phase === "projectCreate" && (
        <CreateProjectScreen onDone={() => requestPhase("projects")} onBack={() => requestPhase("projects")} />
      )}
      {phase === "profile" && (
        <ProfileScreen
          user={user}
          onLogout={handleLogout}
          onBack={goHome}
          onUserUpdate={handleUserUpdate}
          onNewToken={handleNewToken}
          onOpen={requestPhase}
          orgName={user.role === "admin" ? fr.header.ministry : headerOrg}
        />
      )}
      {phase === "glossary" && <GlossaryScreen onBack={() => requestPhase("profile")} onOpen={requestPhase} />}
      {phase === "about" && <AboutScreen onBack={() => requestPhase("profile")} onOpen={requestPhase} />}
      {phase === "capture" && (
        <Suspense fallback={<RouteLoader message={fr.common.openingCamera} />}>
          <ThemeProvider force="dark">
            <CaptureScreen
              onCaptured={handleCaptured}
              onBack={leaveScan}
              project={scanProject}
              initialTree={scanTree}
              onPlantMode={scanProject || scanTree ? undefined : () => requestPhase("plant")}
            />
          </ThemeProvider>
        </Suspense>
      )}
      {phase === "plant" && (
        <Suspense fallback={<RouteLoader message={fr.common.openingCamera} />}>
          <ThemeProvider force="dark">
            <PlantScanScreen onBack={goHome} onTreeMode={() => requestPhase("capture")} />
          </ThemeProvider>
        </Suspense>
      )}
      {phase === "report" && report && (
        <ReportScreen
          report={report}
          exporting={exporting === "report"}
          onValorize={historyReturn ? null : handleValorize}
          onOpenPlan={historyReturn && valorization ? () => requestPhase("valorization") : undefined}
          onExportPdf={exportReport}
          onBack={historyReturn ? goHistory : scanTree ? leaveScan : undefined}
        />
      )}
      {phase === "valorization" && valorization && (
        <Suspense fallback={<RouteLoader message={fr.common.openingPlan} />}>
          <ValorizationScreen
            data={valorization}
            exporting={exporting === "plan"}
            onExportPdf={exportPlan}
            onBack={returnTarget}
          />
        </Suspense>
      )}
      {(phase === "analyzing" || phase === "valorizing") && (
        <LoadingScreen message={phase === "analyzing" ? fr.capture.waiting : fr.common.loading} />
      )}
      {phase === "error" && (
        <EmptyState message={fr.report.error} tone="risk" action={{ label: fr.report.startOver, onPress: goHome }} />
      )}
      {exporting && (
        <View style={styles.exporting}>
          <ActivityIndicator color={colors.accent} size="large" />
          <Text style={styles.exportingText}>{fr.common.exporting}</Text>
        </View>
      )}
      {isTab && !desktop && <BottomNav user={user} active={phase} onChange={handleTabChange} />}
        </DesktopFrame>
        </ErrorBoundary>
      </Shell>
      <BottomInset
        kind={
          isTab
            ? 'nav'
            : phase === 'analyzing' || phase === 'valorizing'
              ? 'band'
              : designed && phase !== 'capture'
                ? 'page'
                : 'legacy'
        }
      />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background, position: "relative" },
  body: { flex: 1, position: "relative" },
  tabPage: { flex: 1 },
  tabHidden: { display: "none" },
  pendingBar: { height: 2, backgroundColor: colors.surface },
  pendingFill: { flex: 1, backgroundColor: colors.accent },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
    zIndex: 2,
  },
  exporting: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(14,21,18,0.8)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  exportingText: { color: colors.text, fontSize: type.body, fontWeight: "700" },
});