import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
    Text,
  TouchableOpacity,
  View,
} from "react-native";

import {
  AuthUser,
  CompanyAreas,
  CompanyResidue,
  companyResidues,
  getCompanySpace,
} from "../api/client";
import RoleHeader from "../components/RoleHeader";
import { fr } from "../i18n/fr";
import CompanyTitles from "../components/CompanyTitles";
import CompanyLogs from "../components/CompanyLogs";
import CompanyTransport from "../components/CompanyTransport";
import CompanyFelling from "../components/CompanyFelling";
import CompanyFiscal from "../components/CompanyFiscal";
import CompanyCertifications from "../components/CompanyCertifications";
import OrgDocuments from "../components/OrgDocuments";
import CompanyAgents from "../components/CompanyAgents";
import CompanyNav, { COMPANY_GROUPS, CompanyTab, groupOf, hiddenTabs } from "../components/CompanyNav";
import MillRegister from "../components/MillRegister";
import CompanyHomeScreen from "./CompanyHomeScreen";
import DocumentCompassScreen from "./DocumentCompassScreen";
import AacFieldScreen from "./AacFieldScreen";
import InventoryImportScreen from "./InventoryImportScreen";
import { treeLabel } from "../utils/trees";
import { makeStyles, useTheme } from "../design/ThemeProvider";

interface Props {
  user: AuthUser;
  onLogout: () => void;
  showHeader?: boolean;
  /** Controlled area / screen (desktop web: the side menu drives it). */
  tab?: CompanyTab;
  onTabChange?: (tab: CompanyTab) => void;
  desktop?: boolean;
}


export default function CompanyScreen({ user, onLogout, showHeader = true, tab: controlledTab, onTabChange, desktop }: Props) {
  const styles = useStyles();
  const theme = useTheme();
  const [residues, setResidues] = useState<CompanyResidue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ownTab, setOwnTab] = useState<CompanyTab>("accueil");
  const tab = controlledTab ?? ownTab;
  const setTab = onTabChange ?? setOwnTab;
  const [areas, setAreas] = useState<CompanyAreas | null>(null);
  const [importing, setImporting] = useState(false);
  const [aacId, setAacId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResidues(await companyResidues());
    } catch (err) {
      console.error("company load failed", err);
      setError(fr.company.error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (tab === "accueil") return;
    getCompanySpace()
      .then((space) => space?.areas && setAreas(space.areas))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const hidden = hiddenTabs(areas);
    if (!hidden.includes(tab)) return;
    const next = COMPANY_GROUPS.find((g) => g.key === groupOf(tab))?.tabs.find((k) => !hidden.includes(k));
    if (next) setTab(next);
  }, [areas, tab, setTab]);

  const LABELS: Record<CompanyTab, string> = {
    accueil: fr.companySpace.groups.accueil,
    equipe: fr.companySpace.tabTeam,
    usine: fr.companySpace.tabMill,
    abattage: fr.felling.tabFelling,
    grumes: fr.traceability.logsTab,
    tracabilite: fr.traceability.transport,
    documents: fr.docs.tab,
    titres: fr.titles.tab,
    cert: fr.cert.tab,
    boussole: fr.companySpace.tabCompass,
    taxes: fr.taxes.tab,
    ccc: fr.fiscal.ccc,
    eudr: fr.fiscal.eudr,
    residues: fr.felling.tabResidues,
  };

  return (
    <View style={styles.container}>
      {showHeader && <RoleHeader title={fr.company.title} subtitle={fr.company.subtitle} />}

      <CompanyNav areas={areas} tab={tab} labels={LABELS} onChange={setTab} hideGroups={desktop} />

      {tab === "accueil" ? (
        <CompanyHomeScreen onOpen={(target) => setTab(target as CompanyTab)} onAreas={setAreas} />
      ) : tab === "equipe" ? (
        <CompanyAgents />
      ) : tab === "usine" ? (
        <MillRegister mode="company" />
      ) : tab === "grumes" ? (
        <CompanyLogs />
      ) : tab === "documents" ? (
        <OrgDocuments />
      ) : tab === "titres" ? (
        <CompanyTitles />
      ) : tab === "tracabilite" ? (
        <CompanyTransport />
      ) : tab === "taxes" || tab === "ccc" || tab === "eudr" ? (
        <CompanyFiscal key={tab} view={tab} />
      ) : tab === "cert" ? (
        <CompanyCertifications />
      ) : tab === "boussole" ? (
        <DocumentCompassScreen />
      ) : tab === "abattage" ? (
        importing ? (
          <InventoryImportScreen
            onBack={() => setImporting(false)}
            onSeeTrees={() => {
              setImporting(false);
              setTab("grumes");
            }}
          />
        ) : aacId != null ? (
          <AacFieldScreen id={aacId} onBack={() => setAacId(null)} />
        ) : (
          <CompanyFelling onImport={() => setImporting(true)} onFollow={() => setTab("grumes")} onOpenAac={setAacId} />
        )
      ) : loading ? (
        <ActivityIndicator style={styles.center} color={theme.c.olive} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity onPress={load}>
            <Text style={styles.link}>{fr.common.retry}</Text>
          </TouchableOpacity>
        </View>
      ) : residues.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{fr.company.empty}</Text>
          <Text style={styles.dim}>{fr.company.emptyHint}</Text>
        </View>
      ) : (
        <FlatList
          data={residues}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.species}>{item.species_scientific_name ?? "—"}</Text>
              <Text style={styles.meta}>
                {fr.company.biomass(item.residue_biomass_kg ?? 0)} · {fr.company.status[item.status]}
                {item.tree_code ? ` · ${treeLabel({ tree_code: item.tree_code, painted_number: item.painted_number })}` : ""}
              </Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  container: { flex: 1, backgroundColor: th.c.bg },
  flex1: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: th.space.sm, padding: th.space.xl },
  dim: { color: th.c.muted, fontSize: 15, fontFamily: th.fonts.body, maxWidth: 520, textAlign: "center" },
  empty: { color: th.c.ink, fontSize: 17, fontFamily: th.fonts.bodyBold, textAlign: "center" },
  error: { color: th.c.risk, fontSize: 15, fontFamily: th.fonts.body },
  link: { color: th.c.olive, fontSize: 15, fontFamily: th.fonts.bodyBold },
  list: { padding: th.space.lg, gap: th.space.sm },
  card: {
    backgroundColor: th.c.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.lg,
    gap: th.space.xs,
  },
  species: { color: th.c.ink, fontSize: 15, fontStyle: "italic", fontFamily: th.fonts.bodyBold },
  meta: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body },
}));
