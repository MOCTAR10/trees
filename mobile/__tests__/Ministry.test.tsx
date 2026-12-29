import { act, fireEvent, render } from "@testing-library/react-native";
import React from "react";
import { Linking } from "react-native";

jest.mock("../src/pdf", () => ({
  exportDashboardPdf: jest.fn(async () => "file://report.pdf"),
  sharePdf: jest.fn(async () => undefined),
}));
jest.mock("../src/api/client", () => ({
  getAdminInbox: jest.fn(async () => ({
    total: 5,
    queues: [
      { key: "pao", label: "PAO d'AAC", authority: "Direction Provinciale", count: 2, oldest_at: "2026-10-04T08:00:00Z" },
      { key: "studies", label: "Études PPF / EIE", authority: "DGFAP / DGE", count: 1, oldest_at: "2026-10-13T08:00:00Z" },
      { key: "anomalies", label: "Anomalies ouvertes", authority: "DGF", count: 2, oldest_at: null },
      { key: "titles", label: "Demandes de titre", authority: "DGF", count: 0, oldest_at: null },
    ],
    alerts: [
      { level: "risk", kind: "anomalies_hard", count: 1 },
      { level: "warn", kind: "taxes_overdue", count: 1, amount_fcfa: 3500000 },
      { level: "warn", kind: "statements_overdue", count: 2 },
    ],
  })),
  dashboardOverview: jest.fn(async () => ({
    harvest: { estimated_volume_m3: 18420 },
    taxes: { receipts_amount_fcfa: 38200000, overdue: 6 },
    carbon: { co2e_kg: 412000 },
  })),
  getMapLayers: jest.fn(async () => ({ labels: {}, layers: {} })),
  getProvinces: jest.fn(async () => [
    { code: "GA-6", name: "Ogooué-Ivindo", organisations: 2, titles: 3, surface_ha: 90000 },
    { code: "GA-7", name: "Ogooué-Lolo", organisations: 1, titles: 1, surface_ha: 60000 },
    { code: "GA-1", name: "Estuaire", organisations: 0, titles: 0, surface_ha: 0 },
  ]),
  getInboxItems: jest.fn(async () => [
    { id: 41, type: "pao", label: "PAO · AAC 41", org_name: "SFD", created_at: "2026-10-04T08:00:00Z", authority: "Direction Provinciale", province_code: "GA-6", province_name: "Ogooué-Ivindo" },
    { id: 3, type: "studies", label: "EIE · CFAD-12", org_name: "CBG", created_at: "2026-10-13T08:00:00Z", authority: "DGFAP / DGE", province_code: "GA-7", province_name: "Ogooué-Lolo" },
  ]),
  getOrganisationDirectory: jest.fn(async () => [
    { id: 10, org_type: "entreprise", name: "Société Forestière Démo", profile_code: "integre", profile_label: "Exploitant intégré", is_active: true, tax_id: null, email: null, phone: null, titles: 2, surface_ha: 64000, provinces: ["GA-6"], accounts: 6, documents_missing: 0, files_pending: 0, taxes_overdue: 0 },
    { id: 11, org_type: "communaute", name: "Communauté de Mikongo", profile_code: "foret_communautaire", profile_label: "Forêt communautaire", is_active: true, tax_id: null, email: null, phone: null, titles: 1, surface_ha: 5000, provinces: ["GA-7"], accounts: 0, documents_missing: 0, files_pending: 0, taxes_overdue: 1 },
    { id: 13, org_type: "entreprise", name: "Scierie Démo", profile_code: null, profile_label: null, is_active: true, tax_id: null, email: null, phone: null, titles: 0, surface_ha: 0, provinces: [], accounts: 1, documents_missing: 0, files_pending: 0, taxes_overdue: 0 },
  ]),
  listOrgProfiles: jest.fn(async () => [{ code: "integre", label: "Exploitant intégré", org_type: "entreprise" }]),
  updateOrganisation: jest.fn(async () => ({})),
  createOrganisation: jest.fn(async () => ({ organization: { id: 40, org_type: "entreprise", profile_code: "integre" } })),
  getOrganisationSheet: jest.fn(async () => ({
    entry: { id: 10, org_type: "entreprise", name: "Société Forestière Démo", profile_code: "integre", profile_label: "Exploitant intégré", surface_ha: 64000, provinces: ["GA-6"] },
    titles: [{ id: 5, title_type: "CFAD", reference: "CFAD-01", status: "actif", zone: "permanent", surface_ha: 64000, province_code: "GA-6", province_source: "geometrie", province_name: "Ogooué-Ivindo" }],
    accounts: [{ id: 14, email: "co@x", display_name: "SFD", first_name: null, last_name: null, matricule: null, role: "company", is_active: true }],
    certifications: [],
    pending: [],
    inventoryImports: [
      { id: 3, organization_id: 10, organization_name: "Société Forestière Démo", aac_id: 29, aac_label: "AAC 2026-2", title_id: 5, title_reference: "CFAD-01", imported_by: 14, imported_by_name: "SFD", imported_by_email: "co@x", file_name: "inventaire_AAC.csv", file_format: "csv", model_version: "proposition-2026-10", rows_total: 6, stems_created: 6, to_fell_count: 3, kept_count: 3, warnings_count: 0, created_at: "2026-10-18T09:00:00Z" },
    ],
    warnings: [{ kind: "tax", tax_type: "superficie", period_year: 2026, label: "Taxe de superficie", status: "en_retard" }],
  })),
  registerTitle: jest.fn(async () => ({ id: 6, status: "actif", province_code: "GA-7" })),
  createOrganisationAccount: jest.fn(async () => ({ id: 30, email: "agent@x.ga", display_name: "Nzé Obiang" })),
  setTitleProvince: jest.fn(async () => ({ id: 5, province_code: "GA-4" })),
}));

import * as client from "../src/api/client";
import { exportDashboardPdf, sharePdf } from "../src/pdf";
import { tabsForRole } from "../src/navigation/tabs";
import InboxScreen, { InboxView } from "../src/screens/ministry/InboxScreen";
import MenuScreen, { MENU_GROUPS } from "../src/screens/ministry/MenuScreen";
import MinistryHomeScreen from "../src/screens/ministry/MinistryHomeScreen";
import OrganisationScreen from "../src/screens/ministry/OrganisationScreen";
import OrganisationsScreen from "../src/screens/ministry/OrganisationsScreen";

const mocked = client as jest.Mocked<typeof client>;
const NOW = new Date("2026-10-14T10:00:00Z");
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

describe("Ministry space", () => {
  beforeEach(() => jest.clearAllMocks());

  it("orders the Ministry bottom bar with the map in the centre", () => {
    expect(tabsForRole("admin").map((t) => t.label)).toEqual([
      "Accueil",
      "À traiter",
      "Carte",
      "Organisations",
      "Menu",
    ]);
    expect(tabsForRole("operator").map((t) => t.key)).toContain("identify");
  });

  it("Tableau de bord shows key figures, alerts, the queues by urgency and provinces", async () => {
    const onOpenInbox = jest.fn();
    const onOpenOrgs = jest.fn();
    const onOpenDomain = jest.fn();
    const view = render(
      <MinistryHomeScreen firstName="Awa" onOpenInbox={onOpenInbox} onOpenOrgs={onOpenOrgs} onOpenDomain={onOpenDomain} now={NOW} />,
    );
    await flush();
    expect(view.getByText("Bonjour, Awa")).toBeTruthy();
    expect(view.getByTestId("kpi-volume")).toHaveTextContent(/18 k/);
    expect(view.getByTestId("kpi-revenue")).toHaveTextContent(/38,2 M/);
    expect(view.getByTestId("alert-anomalies_hard")).toHaveTextContent("1Anomalies gravessur 2 ouvertes");
    expect(view.getByTestId("alert-anomalies_hard").props.accessibilityLabel).toBe("1 Anomalies graves, sur 2 ouvertes");
    expect(view.getByTestId("ministry-summary")).toHaveTextContent(/^3dossiers à traiter/);
    expect(view.getByTestId("queue-pao")).toHaveTextContent(/10 jours · Direction Provinciale/);
    expect(view.queryByTestId("queue-titles")).toBeNull();

    fireEvent.press(view.getByTestId("queue-pao"));
    expect(onOpenInbox).toHaveBeenCalledWith("pao");
    expect(view.queryByTestId("queue-anomalies")).toBeNull();
    fireEvent.press(view.getByTestId("alert-anomalies_hard"));
    expect(onOpenDomain).toHaveBeenCalledWith("anomalies", { anomalies: { severity: "hard", review: "ouverte" } });
    fireEvent.press(view.getByTestId("alert-taxes_overdue"));
    fireEvent.press(view.getByTestId("alert-statements_overdue"));
    expect(onOpenDomain).toHaveBeenCalledWith("anomalies", { anomalies: { type: "etat_annuel_non_transmis" } });
    expect(view.getByTestId("alert-statements_overdue")).toHaveTextContent(/2États annuels dus.*31 mars/);
    expect(view.getByTestId("alert-taxes_overdue")).toHaveTextContent(/3,5 M FCFA dus/);
    expect(onOpenDomain).toHaveBeenCalledWith("fiscal", { dues: "en_retard" });
    fireEvent.press(view.getByTestId("province-GA-6"));
    expect(onOpenOrgs).toHaveBeenCalledWith("GA-6");
    expect(view.queryByTestId("province-GA-1")).toBeNull();
    fireEvent.press(view.getByTestId("provinces-quiet"));
    expect(view.getByTestId("province-GA-1")).toHaveTextContent("Estuaire––");
    fireEvent.press(view.getByTestId("ministry-report"));
    await flush();
    expect(exportDashboardPdf).toHaveBeenCalledTimes(1);
    expect(sharePdf).toHaveBeenCalledWith("file://report.pdf");
  });

  it("Accueil on the phone splits the figures into swipeable pages with a tab strip", async () => {
    const view = render(
      <MinistryHomeScreen firstName="Awa" onOpenInbox={jest.fn()} onOpenOrgs={jest.fn()} onOpenDomain={jest.fn()} now={NOW} />,
    );
    await flush();
    expect(view.getAllByTestId(/^home-tab-/).map((n) => n.props.testID)).toEqual([
      "home-tab-overview",
      "home-tab-wood",
      "home-tab-state",
      "home-tab-territory",
    ]);
    expect(view.getByTestId("home-tab-overview").props.accessibilityState).toEqual({ selected: true });
    expect(view.getByTestId("home-page-overview")).toHaveTextContent(/Bonjour, Awa/);
    expect(view.getByTestId("home-page-state")).toHaveTextContent(/Taux de recouvrement/);
    fireEvent.press(view.getByTestId("home-tab-state"));
    expect(view.getByTestId("home-tab-state").props.accessibilityState).toEqual({ selected: true });
    expect(view.getByTestId("home-tab-overview").props.accessibilityState).toEqual({ selected: false });
  });

  it("À traiter lists every file with authority, province and age, filterable", async () => {
    const onOpenDomain = jest.fn();
    const view = render(<InboxScreen onOpenDomain={onOpenDomain} now={NOW} />);
    await flush();
    expect(view.getByTestId("inbox-total")).toHaveTextContent("2");
    expect(view.getByTestId("inbox-item-pao-41")).toHaveTextContent(/SFD · Ogooué-Ivindo · Compétence : Direction Provinciale · via le Ministère/);
    expect(view.getByTestId("inbox-item-pao-41")).toHaveTextContent(/il y a 10 j/);
    fireEvent.press(view.getByTestId("inbox-type-studies"));
    expect(view.queryByTestId("inbox-item-pao-41")).toBeNull();
    fireEvent.press(view.getByTestId("inbox-type-all"));
    fireEvent.press(view.getByTestId("inbox-province-GA-6"));
    expect(view.queryByTestId("inbox-item-studies-3")).toBeNull();
    fireEvent.press(view.getByTestId("inbox-item-pao-41"));
    expect(onOpenDomain).toHaveBeenCalledWith("titres");
    const onOpenItem = jest.fn();
    view.rerender(<InboxScreen onOpenDomain={onOpenDomain} onOpenItem={onOpenItem} now={NOW} />);
    fireEvent.press(view.getByTestId("inbox-item-pao-41"));
    expect(onOpenItem).toHaveBeenCalledWith("pao", 41, [expect.objectContaining({ id: 41 })]);
  });

  it("À traiter searches by company and reference, and keeps its filters on the way back", async () => {
    const memory: React.MutableRefObject<InboxView | null> = { current: null };
    const list = () => <InboxScreen onOpenDomain={jest.fn()} onOpenItem={jest.fn()} view={memory} now={NOW} />;
    const view = render(list());
    await flush();
    fireEvent.changeText(view.getByTestId("inbox-search"), "zzz");
    expect(view.getByTestId("inbox-empty")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("inbox-search"), "sfd pao");
    fireEvent.press(view.getByTestId("inbox-province-GA-6"));
    fireEvent.press(view.getByTestId("inbox-item-pao-41"));
    view.unmount();
    const back = render(list());
    expect(back.getByTestId("inbox-search").props.value).toBe("sfd pao");
    expect(back.getByTestId("inbox-item-pao-41")).toBeTruthy();
    expect(back.queryByTestId("inbox-item-studies-3")).toBeNull();
    expect(back.getByTestId("inbox-province-GA-6").props.accessibilityState).toEqual({ selected: true });
    await flush();
  });

  it("À traiter puts the answers owed by law first and counts the files without province", async () => {
    const row = (id: number, more: object) => ({ id, type: "documents" as const, label: `Pièce ${id}`, org_name: "SFD", created_at: "2026-08-01T08:00:00Z", authority: "DGF", province_code: null, province_name: null, ...more });
    const rows = [row(1, {}), row(2, { answer_due: "2027-03-16" }), row(3, { answer_due: "2026-10-20", answer_soon: true, province_code: "GA-6" })];
    client.getInboxItems.mockResolvedValueOnce(rows).mockResolvedValueOnce(rows.map((r) => ({ ...r, points: { ko: 0, warn: r.id === 1 ? 2 : 0 } })));
    const view = render(<InboxScreen onOpenDomain={jest.fn()} now={NOW} />);
    await flush();
    expect(view.getAllByTestId(/^inbox-item-/).map((n) => n.props.testID)).toEqual(["inbox-item-documents-3", "inbox-item-documents-2", "inbox-item-documents-1"]);
    expect(view.getByTestId("inbox-item-documents-1")).toHaveTextContent(/2 points à voir/);
    fireEvent.press(view.getByTestId("inbox-province-none"));
    expect(view.queryByTestId("inbox-item-documents-3")).toBeNull();
    expect(view.getAllByTestId(/^inbox-item-/)).toHaveLength(2);
  });

  it("opens À traiter already filtered on a queue", async () => {
    const view = render(<InboxScreen initialType="studies" onOpenDomain={jest.fn()} now={NOW} />);
    await flush();
    expect(view.queryByTestId("inbox-item-pao-41")).toBeNull();
    expect(view.getByTestId("inbox-item-studies-3")).toBeTruthy();
  });

  it("Organisations filters by type, province and search, and creates an organisation", async () => {
    const onOpen = jest.fn();
    const onCreated = jest.fn();
    const view = render(<OrganisationsScreen onOpen={onOpen} onCreated={onCreated} />);
    await flush();
    expect(view.getByTestId("org-total")).toHaveTextContent("3");
    expect(view.getByTestId("org-state-fix")).toHaveTextContent(/^1/);
    expect(view.getByTestId("org-11")).toHaveTextContent(/1 taxe en retard/);
    expect(view.getByTestId("org-13")).toHaveTextContent(/province non renseignée/);
    fireEvent.press(view.getByTestId("org-profile-foret_communautaire"));
    expect(view.queryByTestId("org-10")).toBeNull();
    fireEvent.press(view.getByTestId("org-profile-all"));
    fireEvent.press(view.getByTestId("org-province-GA-6"));
    expect(view.queryByTestId("org-11")).toBeNull();
    fireEvent.press(view.getByTestId("org-province-all"));
    fireEvent.press(view.getByTestId("org-province-none"));
    expect(view.queryByTestId("org-11")).toBeNull();
    expect(view.getByTestId("org-13")).toBeTruthy();
    fireEvent.press(view.getByTestId("org-province-all"));
    fireEvent.changeText(view.getByTestId("org-search"), "societe demo");
    expect(view.queryByTestId("org-10")).toBeNull();
    fireEvent.changeText(view.getByTestId("org-search"), "societe forestiere");
    expect(view.getByTestId("org-10")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("org-search"), "mikongo");
    expect(view.queryByTestId("org-10")).toBeNull();
    fireEvent.press(view.getByTestId("org-11"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 11 }));

    fireEvent.press(view.getByTestId("org-new"));
    await flush();
    fireEvent.changeText(view.getByTestId("org-form-name"), "Bois de la Ngounié");
    fireEvent.press(view.getByTestId("org-form-profile-integre"));
    fireEvent.press(view.getByTestId("org-form-submit"));
    await flush();
    expect(mocked.createOrganisation).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Bois de la Ngounié", profile_code: "integre" }),
    );
    expect(onCreated).toHaveBeenCalled();
  });

  it("organisation sheet: titles with province, compliance, register a title and create an account", async () => {
    const view = render(<OrganisationScreen id={10} onBack={jest.fn()} />);
    await flush();
    expect(view.getByTestId("org-title-5")).toHaveTextContent(/Ogooué-Ivindo \(déduite de la géométrie\)/);
    expect(view.getByTestId("org-compliance")).toHaveTextContent(/Taxe de superficie 2026Taxe en retard/);
    expect(view.getByTestId("org-inventory-import-3")).toHaveTextContent(/inventaire_AAC\.csv · 18\/10\/2026/);
    expect(view.getByTestId("org-inventory-import-3")).toHaveTextContent(/AAC 2026-2 · 6 tiges dont 3 à préserver/);

    fireEvent.press(view.getByTestId("org-register-title"));
    fireEvent.changeText(view.getByTestId("title-register-ref"), "CFAD-99");
    fireEvent.press(view.getByTestId("title-register-province-GA-7"));
    fireEvent.press(view.getByTestId("title-register-submit"));
    await flush();
    expect(mocked.registerTitle).toHaveBeenCalledWith(
      expect.objectContaining({ holder_org_id: 10, title_type: "CFAD", reference: "CFAD-99", status: "actif", province_code: "GA-7" }),
    );

    fireEvent.press(view.getByTestId("org-create-account"));
    fireEvent.press(view.getByTestId("account-create-submit"));
    expect(view.getByText("Indiquez le prénom et le nom.")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("account-create-first"), "Nzé");
    fireEvent.changeText(view.getByTestId("account-create-last"), "Obiang");
    fireEvent.changeText(view.getByTestId("account-create-email"), "agent@x.ga");
    fireEvent.changeText(view.getByTestId("account-create-password"), "Secret123");
    fireEvent.press(view.getByTestId("account-create-submit"));
    await flush();
    expect(mocked.createOrganisationAccount).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ role: "operator", first_name: "Nzé", last_name: "Obiang", email: "agent@x.ga" }),
    );

    fireEvent.press(view.getByTestId("org-title-province-5"));
    await flush();
    fireEvent.press(view.getByTestId("province-pick-GA-6"));
    await flush();
    expect(mocked.setTitleProvince).toHaveBeenCalledWith(5, "GA-6");
  });

  it("organisation sheet: waiting files, identity and accounts open from there", async () => {
    const sheet = await mocked.getOrganisationSheet(10);
    const file = { id: 41, type: "pao", label: "PAO · AAC 2", reference: "PAO-2", created_at: "2026-10-01" } as client.InboxItem;
    mocked.getOrganisationSheet.mockResolvedValue({
      ...sheet,
      pending: [file],
      accounts: [{ id: 5, email: "a@x.ga", display_name: "Awa Obame", first_name: "Awa", last_name: "Obame", matricule: null, role: "operator", is_active: true }],
    });
    const onOpenItem = jest.fn();
    const view = render(<OrganisationScreen id={10} onBack={jest.fn()} onOpenItem={onOpenItem} />);
    await flush();
    fireEvent.press(view.getByTestId("org-pending-pao-41"));
    expect(onOpenItem).toHaveBeenCalledWith("pao", 41, [file]);
    expect(view.getByTestId("org-no-manager")).toBeTruthy();
    expect(view.getByTestId("org-identity")).toHaveTextContent(/Non renseigné/);
    fireEvent.press(view.getByTestId("org-account-5"));
    expect(view.getByTestId("account-sheet")).toHaveTextContent(/Awa Obame/);
    fireEvent.press(view.getByTestId("account-close"));
    fireEvent.press(view.getByTestId("org-edit"));
    await flush();
    expect(view.getByTestId("org-form-profile-integre").props.accessibilityState).toEqual({ checked: true });
    fireEvent.changeText(view.getByTestId("org-form-address"), " Franceville ");
    fireEvent.press(view.getByTestId("org-form-submit"));
    await flush();
    expect(mocked.updateOrganisation).toHaveBeenCalledWith(10, expect.objectContaining({ address: "Franceville", phone: null }));
    mocked.getOrganisationSheet.mockResolvedValue(sheet);
  });

  it("Menu groups the remaining domains", () => {
    const onOpen = jest.fn();
    const onLogout = jest.fn();
    const view = render(<MenuScreen onOpen={onOpen} onLogout={onLogout} />);
    const keys = MENU_GROUPS.flatMap((g) => g.items.map((item) => item.key));
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual([
      "anomalies", "autorites", "comptes", "documents", "especes", "fiscal", "sntbg", "titres", "tracabilite",
    ]);
    for (const key of keys) {
      fireEvent.press(view.getByTestId(`menu-${key}`));
      expect(onOpen).toHaveBeenLastCalledWith(key);
    }
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    fireEvent.press(view.getByTestId("menu-earthranger"));
    expect(open).toHaveBeenLastCalledWith("https://earthranger.greenleaves.ga");
    expect(view.getByTestId("menu-earthranger")).toHaveTextContent(/animaux affichés sont inventés/);
    fireEvent.press(view.getByTestId("menu-logout"));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
