import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";
import * as pdf from "../src/pdf";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import TimberScreen from "../src/screens/ministry/TimberScreen";

const mocked = client as jest.Mocked<typeof client>;
const mockedPdf = pdf as jest.Mocked<typeof pdf>;

const tree = (over: Partial<client.TimberTree> = {}): client.TimberTree => ({
  tree_code: "T-12",
  painted_number: "12",
  species_scientific_name: "Aucoumea klaineana",
  species_common: "Okoumé",
  measured_dbh_cm: 96,
  scan_dbh_cm: 95.2,
  scanned_at: "2026-12-20T09:00:00Z",
  status: "abattu",
  kept: false,
  felled_at: "2026-12-21T09:00:00Z",
  updated_at: "2026-12-21T09:00:00Z",
  last_event: "abattu",
  last_at: "2026-12-21T09:00:00Z",
  last_received_at: "2026-12-21T09:00:20Z",
  last_actor: "Léa",
  announced: false,
  unannounced: false,
  aac_id: 40,
  aac_label: "AAC 2026-1",
  title_id: 30,
  title_type: "CFAD",
  title_reference: "C-1",
  org_id: 7,
  org_name: "Bois SA",
  holder_name: "Bois SA",
  province_code: "GA-6",
  province_name: "Ogooué-Ivindo",
  sntbg_ref: null,
  needs_ref: true,
  ...over,
});
const standing = tree({ tree_code: "T-13", painted_number: "13", status: "inventorie", scan_dbh_cm: null, scanned_at: null, felled_at: null, needs_ref: false, kept: true, last_event: null, last_at: null, last_received_at: null, last_actor: null });
const group = (over: Partial<client.TimberGroup>): client.TimberGroup => ({
  status: "abattu",
  province_code: "GA-6",
  province_name: "Ogooué-Ivindo",
  org_id: 7,
  org_name: "Bois SA",
  aac_id: 40,
  aac_label: "AAC 2026-1",
  today: true,
  trees: 3,
  sans_reference: 1,
  annonce: 0,
  sans_annonce: 1,
  sans_photo: 0,
  a_preserver: 0,
  ...over,
});
const REGISTER: client.TimberRegister = {
  groups: [group({}), group({ status: "inventorie", trees: 5, sans_reference: 0, today: false, annonce: 1, sans_annonce: 0, sans_photo: 1, a_preserver: 2 })],
  items: [tree(), standing],
};
const SHEET: client.TimberSheet = {
  ...tree(),
  hammer_mark: "M-1",
  abandon_label: null,
  latitude: -0.7,
  longitude: 12.5,
  history: [{ event: "avant_coupe", created_at: "2026-12-21T08:00:00Z", note: null, transport_document_id: null, actor: "Léa", latitude: null, longitude: null, photo_id: 77 }, { event: "abattu", created_at: "2026-12-21T09:00:00Z", note: null, transport_document_id: null, actor: "Léa", latitude: null, longitude: null }],
  scans: [
    {
      id: 1,
      created_at: "2026-12-20T09:00:00Z",
      species_scientific_name: "Aucoumea klaineana",
      measured_dbh_cm: 95.2,
      dbh_method: "operator_edges",
      dbh_uncertainty_cm: 2,
      estimated_height_m: 31,
      distance_m: 12,
      actor: "Léa",
    },
  ],
  transports: [],
  controls: [{ id: 1, control_type: "marquage", result: "non_conforme", notes: "Numéro illisible", pv_reference: "PV-1", controlled_at: "2026-12-22", inspector: "Paul" }],
  anomalies: [{ type: "below_dme", severity: "hard", label: "Sous le DME", detail: "DBH 60 cm", review_status: "ouverte" }],
};

beforeEach(() => {
  jest.clearAllMocks();
  mocked.getTimberRegister.mockResolvedValue(REGISTER);
  mocked.getTimberSheet.mockResolvedValue(SHEET);
  mocked.getProvinces.mockResolvedValue([
    { code: "GA-1", name: "Estuaire" },
    { code: "GA-6", name: "Ogooué-Ivindo" },
  ] as client.ProvinceSummary[]);
  mocked.getStatement.mockResolvedValue({
    period: { year: 2026, quarter: null },
    totals: { stems_felled: 3, estimated_volume_m3: 9.5, by_status: { abattu: 3 } },
    by_species: [{ species: "Aucoumea klaineana", stems: 3, volume_m3: 9.5 }],
    transformation_rate: 0.5,
    abandoned: [],
    transport: { documents: 2, volume_m3: 5.19 },
  });
  mockedPdf.exportTimberPdf.mockResolvedValue("file://arbres.pdf");
  mockedPdf.exportStatementPdf.mockResolvedValue("file://etat.pdf");
  mockedPdf.sharePdf.mockResolvedValue(undefined);
  mockedPdf.openProofFile.mockResolvedValue(undefined);
});

const lastFilters = () => mocked.getTimberRegister.mock.calls.at(-1)?.[0];

describe("Traçabilité du bois", () => {
  it("shows the whole path of the wood with inventory and scan side by side", async () => {
    const view = render(<TimberScreen />);
    await waitFor(() => expect(view.getByTestId("timber-T-12")).toHaveTextContent(/n° 12 · Okoumé.*96,0 cm · Scan : 95,2 cm.*À compléter/));
    expect(view.getByTestId("timber-total")).toHaveTextContent("8");
    expect(view.getByTestId("timber-stage-inventorie")).toHaveTextContent(/5/);
    expect(view.getByTestId("timber-T-13")).toHaveTextContent(/Pas encore scanné.*À préserver/);
  });

  it("filters by stage and by what is missing, and exports the selection", async () => {
    const view = render(<TimberScreen />);
    await waitFor(() => expect(view.getByTestId("timber-T-12")).toBeTruthy());
    fireEvent.press(view.getByTestId("timber-stage-abattu"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ stage: "abattu", flag: null }));
    fireEvent.press(view.getByTestId("timber-flag-sans_reference"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ stage: "abattu", flag: "sans_reference" }));
    fireEvent.press(view.getByTestId("timber-flag-a_preserver"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ stage: "abattu", flag: "a_preserver" }));
    fireEvent.press(view.getByTestId("timber-export"));
    await waitFor(() => expect(mockedPdf.exportTimberPdf).toHaveBeenCalledWith(expect.objectContaining({ flag: "a_preserver" })));
    expect(mockedPdf.sharePdf).toHaveBeenCalledWith("file://arbres.pdf");
  });

  it("keeps the companies and AACs behind « Filtrer » on the phone, and tells how many are in use", async () => {
    mocked.getTimberRegister.mockResolvedValue({ ...REGISTER, groups: [...REGISTER.groups, group({ org_id: 8, org_name: "Autre SA", aac_id: 41, province_code: "GA-5", province_name: "Nyanga" })] });
    const view = render(<TimberScreen />);
    await waitFor(() => expect(view.getByTestId("timber-T-12")).toBeTruthy());
    expect(view.queryByTestId("timber-org-7")).toBeNull();
    fireEvent.press(view.getByTestId("timber-filters"));
    fireEvent.press(view.getByTestId("timber-org-7"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ org_id: 7 }));
    expect(view.getByTestId("timber-filters")).toHaveTextContent("1");
    fireEvent.press(view.getByTestId("timber-aac-40"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ org_id: 7, aac_id: 40 }));
  });

  it("shows every province, those without a tree included", async () => {
    const view = render(<TimberScreen />);
    await waitFor(() => expect(view.getByTestId("timber-province-GA-1")).toHaveTextContent("Estuaire0"));
    expect(view.getByTestId("timber-province-GA-6")).toHaveTextContent("Ogooué-Ivindo8");
    fireEvent.press(view.getByTestId("timber-province-GA-1"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ provinces: ["GA-1"] }));
    fireEvent.press(view.getByTestId("timber-province-GA-6"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ provinces: ["GA-1", "GA-6"] }));
    fireEvent.press(view.getByTestId("timber-province-GA-1"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ provinces: ["GA-6"] }));
    fireEvent.press(view.getByTestId("timber-province-all"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ provinces: [] }));
  });

  it("asks the server once the typing stops", async () => {
    const view = render(<TimberScreen />);
    await waitFor(() => expect(view.getByTestId("timber-T-12")).toBeTruthy());
    fireEvent.changeText(view.getByTestId("timber-search"), "1");
    fireEvent.changeText(view.getByTestId("timber-search"), "12");
    await waitFor(() => expect(lastFilters()).toMatchObject({ q: "12" }));
    expect(mocked.getTimberRegister).toHaveBeenCalledTimes(2);
  });

  it("opens the file of a tree", async () => {
    const view = render(<TimberScreen />);
    fireEvent.press(await view.findByTestId("timber-T-12"));
    await waitFor(() => expect(view.getByTestId("tree-scans")).toHaveTextContent(/95,2 cm ± 2,0 cm.*à 12 m de la position d'inventaire/));
    fireEvent.press(view.getByTestId("tree-photo-open"));
    expect(mockedPdf.openProofFile).toHaveBeenCalledWith(expect.objectContaining({ id: 77, mime_type: "image/jpeg" }));
    expect(view.getByTestId("tree-anomalies")).toHaveTextContent(/Sous le DME/);
    expect(view.getByTestId("tree-controls")).toHaveTextContent(/Marquage.*Non conforme/);
    fireEvent.press(view.getByTestId("tree-close"));
    expect(view.queryByTestId("tree-sheet")).toBeNull();
  });

  it("opens the statements on the current year and follows the quarter", async () => {
    const year = new Date().getFullYear();
    const view = render(<TimberScreen />);
    await act(async () => {
      fireEvent.press(view.getByText("Volumes"));
    });
    await waitFor(() => expect(view.getByTestId("statement-felled")).toHaveTextContent(/3/));
    expect(mocked.getStatement).toHaveBeenCalledWith(year, null);
    expect(view.getByTestId("timber-statements")).toHaveTextContent(/50 %Taux de transformation2 sur 3 abattus/);
    fireEvent.press(view.getByText("T1"));
    await waitFor(() => expect(mocked.getStatement).toHaveBeenLastCalledWith(year, 1));
    await waitFor(() => expect(view.getByTestId("statement-felled")).toBeTruthy());
    fireEvent.press(view.getByTestId("export-statement"));
    await waitFor(() => expect(mockedPdf.exportStatementPdf).toHaveBeenCalledWith(year, 1));
  });

  it("puts the latest movement on each tree and singles out those of today", async () => {
    mocked.getTimberRegister.mockResolvedValue({
      groups: REGISTER.groups,
      items: [
        tree({ unannounced: true, last_received_at: "2026-12-21T11:00:00Z" }),
        tree({ tree_code: "T-14", painted_number: "14", status: "inventorie", last_event: "avant_coupe", announced: true, felled_at: null, needs_ref: false }),
      ],
    });
    const view = render(<TimberScreen />);
    await waitFor(() => expect(view.getByTestId("timber-T-12")).toHaveTextContent(/Abattu.*21 déc.*Léa · Reçu le 21 déc.*Coupé sans vérification/));
    expect(view.getByTestId("timber-T-14")).toHaveTextContent(/Vérifié, à couper/);
    expect(view.queryByText("En direct")).toBeNull();
    expect(view.getByTestId("timber-today")).toHaveTextContent(/3/);
    fireEvent.press(view.getByTestId("timber-today"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ today: true }));
    fireEvent.press(view.getByTestId("timber-flag-sans_annonce"));
    await waitFor(() => expect(lastFilters()).toMatchObject({ today: true, flag: "sans_annonce" }));
  });

  it("refreshes by itself and says when it cannot", async () => {
    jest.useFakeTimers();
    const view = render(<TimberScreen />);
    await waitFor(() => expect(view.getByTestId("timber-T-12")).toBeTruthy());
    const before = mocked.getTimberRegister.mock.calls.length;
    mocked.getTimberRegister.mockRejectedValueOnce(new Error("réseau"));
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(mocked.getTimberRegister.mock.calls.length).toBe(before + 1);
    expect(view.getByTestId("timber-updated")).toHaveTextContent(/nouvel essai/);
    expect(view.getByTestId("timber-T-12")).toBeTruthy();
    view.unmount();
    jest.useRealTimers();
  });
});
