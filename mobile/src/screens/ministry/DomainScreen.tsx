import React, { useState } from "react";
import { View } from "react-native";

import { useDesktop } from "../../design/layout";
import { makeStyles } from "../../design/ThemeProvider";
import { ScreenHeader } from "../../design/ui";
import { fr } from "../../i18n/fr";
import DocumentCompassScreen from "../DocumentCompassScreen";
import SpeciesDetailScreen from "../SpeciesDetailScreen";
import SpeciesScreen from "../SpeciesScreen";
import AccountsScreen from "./AccountsScreen";
import AnomaliesScreen from "./AnomaliesScreen";
import { CertificationFilters } from "./CertificationsScreen";
import FiscalScreen, { FiscalTab } from "./FiscalScreen";
import { DomainFilter } from "./shared";
import DocumentsScreen, { DocumentFilters } from "./DocumentsScreen";
import { DomainKey } from "./shared";
import SntbgScreen from "./SntbgScreen";
import TimberScreen from "./TimberScreen";
import TitlesScreen from "./TitlesScreen";

const t = fr.ministry;

interface Props {
  domain: DomainKey;
  /** What the Accueil asked to see in this domain. */
  filter?: DomainFilter;
  onBack: () => void;
  onOpenOrganisation?: (id: number) => void;
  onOpenTitle?: (id: number) => void;
  onOpenDocument?: (id: number) => void;
  /** Filters of the documents register, kept while one of them is open. */
  documentFilters?: DocumentFilters;
  onDocumentFilters?: (filters: DocumentFilters) => void;
  /** Tab of the taxes, kept while a certificate is open. */
  fiscalTab?: FiscalTab;
  onFiscalTab?: (tab: FiscalTab) => void;
  onOpenCertification?: (id: number) => void;
  certificationFilters?: CertificationFilters;
  onCertificationFilters?: (filters: CertificationFilters) => void;
}

function Species() {
  const [selected, setSelected] = useState<string | null>(null);
  return selected ? (
    <SpeciesDetailScreen name={selected} onBack={() => setSelected(null)} />
  ) : (
    <SpeciesScreen onOpenSpecies={(sp) => setSelected(sp.scientific_name)} />
  );
}

/** A Ministry domain opened from the Menu, the Accueil or À traiter; on the desktop the top bar carries its title. */
export default function DomainScreen({
  domain,
  filter,
  onBack,
  onOpenOrganisation,
  onOpenTitle,
  onOpenDocument,
  documentFilters,
  onDocumentFilters,
  fiscalTab,
  onFiscalTab,
  onOpenCertification,
  certificationFilters,
  onCertificationFilters,
}: Props) {
  const s = useStyles();
  const desktop = useDesktop();
  const body = (() => {
    switch (domain) {
      case "titres":
        return <TitlesScreen onOpen={(id) => onOpenTitle?.(id)} />;
      case "comptes":
        return <AccountsScreen onOpenOrganisation={onOpenOrganisation} />;
      case "documents":
        return <DocumentsScreen initialFilters={documentFilters} onFilters={onDocumentFilters} onOpen={(id) => onOpenDocument?.(id)} />;
      case "anomalies":
        return <AnomaliesScreen initialFilters={filter?.anomalies} />;
      case "tracabilite":
        return <TimberScreen initialStage={filter?.stage} />;
      case "fiscal":
        return (
          <FiscalScreen
            initialTab={fiscalTab}
            initialDues={filter?.dues}
            onTab={onFiscalTab}
            certificationFilters={certificationFilters}
            onCertificationFilters={onCertificationFilters}
            onOpenCertification={onOpenCertification}
          />
        );
      case "especes":
        return <Species />;
      case "sntbg":
        return <SntbgScreen />;
      case "autorites":
        return <DocumentCompassScreen administrations />;
      default:
        return null;
    }
  })();
  return (
    <View style={s.screen} testID={`domain-${domain}`}>
      {desktop ? null : <ScreenHeader eyebrow={t.menuTitle} title={t.domains[domain]} onBack={onBack} backLabel={fr.history.back} />}
      <View style={s.flex}>{body}</View>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  flex: { flex: 1 },
}));
