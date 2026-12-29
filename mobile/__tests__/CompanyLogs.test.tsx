import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";
import * as pdf from "../src/pdf";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-camera", () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true }, jest.fn()] }));
jest.mock("expo-file-system/legacy", () => ({ documentDirectory: "file:///doc/" }));
jest.mock("expo-location", () => ({ Accuracy: { High: 4 }, requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "denied" })) }));
jest.mock("../src/api/client");
jest.mock("../src/pdf");

import CompanyLogs from "../src/components/CompanyLogs";
import CompanyTransport from "../src/components/CompanyTransport";

const mocked = client as jest.Mocked<typeof client>;
const mockedPdf = pdf as jest.Mocked<typeof pdf>;

const DF10 = [
  {
    tree_code: "GA-1",
    species_scientific_name: "Aucoumea klaineana",
    measured_dbh_cm: 80,
    marking_type: "qr",
    status: "inventorie",
    hammer_mark: "M-1",
    felled_at: null,
    abandon_code: null,
    abandon_label: null,
    df10_notes: null,
    permit_number: "P-1",
    aac_label: "AAC-1",
    title_id: 30,
    aac_id: 40,
  },
];

const DOCS = [
  {
    id: 1,
    org_id: 10,
    doc_type: "bordereau_roulage" as const,
    reference: "BDR-ABC",
    from_label: "AAC-1",
    to_label: "Port",
    tree_codes: ["GA-1"],
    volume_m3: 4.21,
    status: "brouillon" as const,
    transporter: null,
    vehicle_ref: null,
    title_id: null,
    aac_id: null,
    created_at: "now",
  },
];

describe("CompanyLogs and CompanyTransport", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.parseScannedCode.mockImplementation((raw: string) => ({ kind: "tree", code: raw }) as never);
    mocked.listDf10.mockResolvedValue(DF10);
    mocked.listTransportDocuments.mockResolvedValue(DOCS);
    mocked.listTransportDestinations.mockResolvedValue([{ id: 20, name: "Scierie Demo", org_type: "entreprise" }]);
    mockedPdf.exportDf10Pdf.mockResolvedValue("file://df10.pdf");
    mockedPdf.exportTransportPdf.mockResolvedValue("file://transport.pdf");
    mockedPdf.sharePdf.mockResolvedValue(undefined);
  });

  it("lists the DF10 register and records an abandonment", async () => {
    mocked.setDf10Abandon.mockResolvedValue({ ...DF10[0], abandon_code: "creux" });

    mocked.getTreeCustody.mockResolvedValue({
      tree_code: "GA-1", status: "inventorie", status_label: "Inventorié", is_holder: true, next_event: "abattu", history: [], can_receive: false, transport: null,
    } as never);
    const { getByText, getByTestId, queryByTestId } = render(<CompanyLogs />);
    await waitFor(() => expect(getByText("GA-1")).toBeTruthy());

    fireEvent.press(getByTestId("log-GA-1"));
    await waitFor(() => expect(getByTestId("custody-number")).toBeTruthy());
    expect(queryByTestId("custody-record")).toBeNull();
    fireEvent.press(getByTestId("abandon-GA-1"));
    fireEvent.press(getByTestId("abandon-submit"));

    await waitFor(() =>
      expect(mocked.setDf10Abandon).toHaveBeenCalledWith("GA-1", {
        abandon_code: "creux",
        notes: null,
      }),
    );
  });

  it("attaches a slip to the felled logs, picked and never typed", async () => {
    mocked.createTransportDocument.mockResolvedValue(DOCS[0]);
    mocked.actOnTransportDocument.mockResolvedValue(DOCS[0] as never);
    const log = (tree_code: string, aac_label: string, aac_id: number) => ({ ...DF10[0], id: 1, tree_code, aac_label, aac_id }) as never;
    mocked.listRegistryTrees.mockImplementation(async (status) =>
      status === "abattu" ? [log("GA-1", "AAC-1", 40), log("GA-2", "AAC-1", 40), log("GA-3", "AAC-1", 40), log("GA-9", "AAC-2", 41)] : [],
    );

    const { getByTestId, getByText, queryByTestId } = render(<CompanyTransport />);
    await waitFor(() => expect(getByTestId("transport-pdf-1")).toBeTruthy());
    fireEvent.press(getByTestId("new-transport"));
    await waitFor(() => expect(getByTestId("transport-log-GA-2")).toBeTruthy());
    expect(queryByTestId("transport-log-GA-1")).toBeNull();

    fireEvent.press(getByTestId("transport-submit"));
    expect(getByText("Indiquez la référence du document SNTBG.")).toBeTruthy();
    fireEvent.changeText(getByTestId("transport-reference"), "SNTBG-T-1");
    fireEvent.press(getByTestId("transport-submit"));
    expect(getByText("Choisissez au moins une grume.")).toBeTruthy();

    fireEvent.press(getByText("AAC-1"));
    expect(queryByTestId("transport-log-GA-9")).toBeNull();
    fireEvent.press(getByTestId("transport-pick-all"));
    expect(getByTestId("transport-picked")).toHaveTextContent("2 grumes choisies");
    fireEvent.press(getByTestId("transport-dest-20"));
    fireEvent.press(getByTestId("transport-submit"));

    await waitFor(() =>
      expect(mocked.createTransportDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          tree_codes: ["GA-2", "GA-3"],
          reference: "SNTBG-T-1",
          from_label: "AAC-1",
          aac_id: 40,
          to_label: "Scierie Demo",
          destination_org_id: 20,
        }),
      ),
    );
    await waitFor(() => expect(mocked.actOnTransportDocument).toHaveBeenCalledWith(1, "emis"));
    await waitFor(() => expect(getByText("Départ confirmé : les grumes sont en route.")).toBeTruthy());
  });

  it("advances a document and exports its PDF", async () => {
    mocked.actOnTransportDocument.mockResolvedValue({ ...DOCS[0], status: "emis" });

    const { getByTestId } = render(<CompanyTransport />);
    await waitFor(() => expect(getByTestId("transport-advance-1")).toBeTruthy());

    fireEvent.press(getByTestId("transport-advance-1"));
    await waitFor(() =>
      expect(mocked.actOnTransportDocument).toHaveBeenCalledWith(1, "emis"),
    );

    fireEvent.press(getByTestId("transport-pdf-1"));
    await waitFor(() => expect(mockedPdf.exportTransportPdf).toHaveBeenCalledWith(1));
    expect(mockedPdf.sharePdf).toHaveBeenCalledWith("file://transport.pdf");
  });

  it("exports the DF10 carnet as PDF", async () => {
    const { getByTestId } = render(<CompanyLogs />);
    await waitFor(() => expect(getByTestId("export-df10")).toBeTruthy());

    fireEvent.press(getByTestId("export-df10"));
    await waitFor(() => expect(mockedPdf.exportDf10Pdf).toHaveBeenCalled());
    expect(mockedPdf.sharePdf).toHaveBeenCalledWith("file://df10.pdf");
  });
});

describe("Company incoming slips", () => {
  it("lets the destination receive an incoming slip but not issue it", async () => {
    jest.clearAllMocks();
    mocked.listDf10.mockResolvedValue([]);
    mocked.listTransportDestinations.mockResolvedValue([]);
    mocked.listTransportDocuments.mockResolvedValue([
      { ...DOCS[0], id: 7, status: "emis", direction: "entrant", org_name: "Société Forestière Démo", destination_org_id: 20 },
      { ...DOCS[0], id: 8, status: "emis", direction: "sortant", destination_org_id: 20, destination_name: "Scierie Demo" },
    ]);
    mocked.actOnTransportDocument.mockResolvedValue({ ...DOCS[0], status: "receptionne" });
    const view = render(<CompanyTransport />);
    await waitFor(() => expect(view.getByTestId("transport-advance-7")).toBeTruthy());
    expect(view.getByText(/Expédié par Société Forestière Démo/)).toBeTruthy();
    expect(view.getByText(/Destinataire : Scierie Demo/)).toBeTruthy();
    expect(view.queryByTestId("transport-advance-8")).toBeNull();
    fireEvent.press(view.getByTestId("transport-advance-7"));
    await waitFor(() => expect(mocked.actOnTransportDocument).toHaveBeenCalledWith(7, "receptionne"));
  });

  it("filters the carnet by AAC and by status, and exports the selection", async () => {
    mocked.listDf10.mockResolvedValue([
      { ...DF10[0], tree_code: "GA-1", aac_id: 40, aac_label: "AAC-1", status: "abattu" },
      { ...DF10[0], tree_code: "GA-2", aac_id: 41, aac_label: "AAC-2", status: "abattu" },
      { ...DF10[0], tree_code: "GA-3", aac_id: 41, aac_label: "AAC-2", status: "inventorie" },
    ]);
    const view = render(<CompanyLogs />);
    await waitFor(() => view.getByText("GA-1"));
    expect(view.getByText("GA-3")).toBeTruthy();

    fireEvent.press(view.getByTestId("aac-41"));
    expect(view.queryByText("GA-1")).toBeNull();
    expect(view.getByText("GA-2")).toBeTruthy();
    expect(view.getByTestId("logs-count")).toHaveTextContent("2 arbres sur 3");

    fireEvent.press(view.getByTestId("status-inventorie"));
    expect(view.queryByText("GA-2")).toBeNull();
    expect(view.getByText("GA-3")).toBeTruthy();

    fireEvent.press(view.getByTestId("export-df10"));
    await waitFor(() => expect(mockedPdf.exportDf10Pdf).toHaveBeenCalledWith({ aac_id: 41, status: "inventorie" }));
  });

  it("finds a tree by its number, and never offers to abandon a log received from another", async () => {
    mocked.listDf10.mockResolvedValue([
      { ...DF10[0], tree_code: "GA-1", painted_number: "12", own: true },
      { ...DF10[0], tree_code: "GA-2", painted_number: "31", own: false, status: "abattu" },
    ]);
    const view = render(<CompanyLogs />);
    await waitFor(() => view.getByText("n° 12"));
    fireEvent.changeText(view.getByTestId("logs-search"), "n° 31");
    expect(view.queryByText("n° 12")).toBeNull();
    expect(view.getByTestId("log-GA-2")).toHaveTextContent(/Reçue d'une autre organisation/);
    fireEvent.press(view.getByTestId("log-GA-2"));
    await waitFor(() => expect(view.getByTestId("logs-back")).toBeTruthy());
    expect(view.queryByTestId("abandon-GA-2")).toBeNull();
  });
});
