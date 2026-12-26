import React, { useState } from "react";
import { View } from "react-native";

import AdminAnomalies from "../../components/AdminAnomalies";
import AdminFiscal from "../../components/AdminFiscal";
import AdminTraceability from "../../components/AdminTraceability";
import { useDesktop } from "../../design/layout";
import { makeStyles } from "../../design/ThemeProvider";
import { ScreenHeader } from "../../design/ui";
import { fr } from "../../i18n/fr";
import DocumentCompassScreen from "../DocumentCompassScreen";
import SpeciesDetailScreen from "../SpeciesDetailScreen";
import SpeciesScreen from "../SpeciesScreen";
import AccountsScreen from "./AccountsScreen";
import CertificationsScreen, { CertificationFilters } from "./CertificationsScreen";
import ControlsScreen from "./ControlsScreen";
import DeclarationsScreen, { DeclarationFilters } from "./DeclarationsScreen";
import DocumentsScreen, { DocumentFilters } from "./DocumentsScreen";
import { DomainKey } from "./shared";
import SntbgScreen from "./SntbgScreen";
import TitlesScreen from "./TitlesScreen";

const t = fr.ministry;

interface Props {
  domain: DomainKey;
  onBack: () => void;
  onOpenOrganisation?: (id: number) => void;
  onOpenTitle?: (id: number) => void;
  onOpenDocument?: (id: number) => void;
  /** Filters of the documents register, kept while one of them is open. */
  documentFilters?: DocumentFilters;
  onDocumentFilters?: (filters: DocumentFilters) => void;
  onOpenDeclaration?: (id: number) => void;
  declarationFilters?: DeclarationFilters;
  onDeclarationFilters?: (filters: DeclarationFilters) => void;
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
  onBack,
  onOpenOrganisation,
  onOpenTitle,
  onOpenDocument,
  documentFilters,
  onDocumentFilters,
  onOpenDeclaration,
  declarationFilters,
  onDeclarationFilters,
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
      case "declarations":
        return (
          <DeclarationsScreen
            initialFilters={declarationFilters}
            onFilters={onDeclarationFilters}
            onOpen={(id) => onOpenDeclaration?.(id)}
          />
        );
      case "documents":
        return <DocumentsScreen initialFilters={documentFilters} onFilters={onDocumentFilters} onOpen={(id) => onOpenDocument?.(id)} />;
      case "certifications":
        return (
          <CertificationsScreen
            initialFilters={certificationFilters}
            onFilters={onCertificationFilters}
            onOpen={(id) => onOpenCertification?.(id)}
          />
        );
      case "anomalies":
        return <AdminAnomalies />;
      case "tracabilite":
        return <AdminTraceability />;
      case "fiscal":
        return <AdminFiscal />;
      case "especes":
        return <Species />;
      case "controles":
        return <ControlsScreen />;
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
