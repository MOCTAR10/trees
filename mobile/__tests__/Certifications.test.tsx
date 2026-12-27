import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import CertificationsScreen from "../src/screens/ministry/CertificationsScreen";
import DecisionScreen from "../src/screens/ministry/DecisionScreen";

const mocked = client as jest.Mocked<typeof client>;

const fsc: client.Certification = {
  id: 1,
  org_id: 10,
  title_id: 5,
  scheme: "FSC",
  cert_type: "gestion_durable",
  certificate_ref: "FSC-1",
  surface_ha: 118500,
  valid_from: "2026-01-01",
  valid_to: "2099-01-01",
  status: "actif",
  created_at: "2026-01-01T00:00:00Z",
  org_name: "Bois SA",
  title_label: "CFAD · HO-01",
  has_file: true,
};
const pafc: client.Certification = { ...fsc, id: 2, scheme: "PAFC", certificate_ref: "PAFC-1", surface_ha: 100000 };
const olb: client.Certification = { ...fsc, id: 3, scheme: "OLB", cert_type: "legalite_plus", title_id: null, title_label: null, status: "rejete", org_name: "Export SA" };
const ls: client.Certification = { ...olb, id: 4, scheme: "LS", status: "soumis", has_file: false };

const detail = (status: "actif" | "suspendu", motif: string | null): client.InboxDetail => ({
  id: 1,
  type: "certifications",
  label: "FSC · FSC-1",
  org_name: "Bois SA",
  created_at: fsc.created_at,
  authority: "DGF",
  province_code: null,
  province_name: null,
  facts: [],
  checks: [],
  items: [],
  approve_label: "Conforme",
  blocking: false,
  result: { status, finished: false, motif, verified_at: "2026-12-01", verified_by: "Paul Nguema" },
});

describe("Certifications register", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.listCertifications.mockResolvedValue([fsc, pafc, olb, ls]);
  });

  it("filters by state, scheme and text, counts a title once, and opens a certificate", async () => {
    const onOpen = jest.fn();
    const onFilters = jest.fn();
    const view = render(<CertificationsScreen onOpen={onOpen} onFilters={onFilters} />);
    await waitFor(() => expect(view.getByTestId("certificate-total")).toHaveTextContent("4"));
    expect(view.getByTestId("certificate-area")).toHaveTextContent(/^118\s500 ha certifiés/);
    expect(view.getByText("Fichier non joint")).toBeTruthy();

    fireEvent.press(view.getByTestId("certificate-state-ecarte"));
    expect(view.getByTestId("certificate-3")).toBeTruthy();
    expect(view.queryByTestId("certificate-1")).toBeNull();

    fireEvent.press(view.getByTestId("certificate-scheme-PAFC"));
    expect(onFilters).toHaveBeenLastCalledWith({ scheme: "PAFC", state: "ecarte" });
    expect(view.getByTestId("certificate-empty")).toBeTruthy();
    fireEvent.press(view.getByTestId("empty-clear"));
    expect(onFilters).toHaveBeenLastCalledWith({ scheme: null, state: null });
    expect(view.getByTestId("certificate-2")).toBeTruthy();

    fireEvent.changeText(view.getByTestId("certificate-search"), "ho-01");
    expect(view.queryByTestId("certificate-3")).toBeNull();
    fireEvent.press(view.getByTestId("certificate-1"));
    expect(onOpen).toHaveBeenCalledWith(1);
  });

  it("records a suspension with its reason, then lifts it", async () => {
    mocked.getInboxDetail.mockResolvedValueOnce(detail("actif", null)).mockResolvedValueOnce(detail("suspendu", "Audit")).mockResolvedValue(detail("actif", null));
    mocked.decideCertification.mockResolvedValue(fsc);
    const view = render(<DecisionScreen type="certifications" id={1} onBack={jest.fn()} onDecided={jest.fn()} />);
    await act(async () => undefined);
    expect(view.queryByTestId("decision-approve")).toBeNull();

    fireEvent.press(view.getByTestId("certificate-suspend"));
    fireEvent.press(view.getByTestId("certificate-suspend-confirm"));
    expect(mocked.decideCertification).not.toHaveBeenCalled();
    fireEvent.changeText(view.getByTestId("certificate-motif"), "Audit");
    fireEvent.press(view.getByTestId("certificate-suspend-confirm"));
    await waitFor(() => expect(view.getByTestId("certificate-lift")).toBeTruthy());
    expect(mocked.decideCertification).toHaveBeenLastCalledWith(1, "suspendu", "Audit");

    fireEvent.press(view.getByTestId("certificate-lift"));
    await waitFor(() => expect(view.getByTestId("certificate-suspend")).toBeTruthy());
    expect(mocked.decideCertification).toHaveBeenLastCalledWith(1, "actif", null);
  });
});
