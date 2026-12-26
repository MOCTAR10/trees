import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import DecisionScreen from "../src/screens/ministry/DecisionScreen";
import DeclarationsScreen from "../src/screens/ministry/DeclarationsScreen";

const mocked = client as jest.Mocked<typeof client>;

const pending: client.Declaration = {
  id: 41,
  company_id: 1,
  permit_type: "CFAD",
  permit_number: "HO-01",
  ufa_label: "UFA 1",
  aac_label: "AAC 2026-1",
  campaign_year: 2026,
  status: "soumise",
  decision_motif: null,
  line_count: 2,
  flagged_count: 1,
  felled_count: 0,
  created_at: "2026-12-01T00:00:00Z",
  org_name: "Bois SA",
};
const verified: client.Declaration = { ...pending, id: 40, status: "autorisee", line_count: 5, felled_count: 3, flagged_count: 0 };
const refused: client.Declaration = { ...pending, id: 39, status: "rejetee", permit_type: "foret_communautaire", org_name: "Massaha" };

describe("Felling declarations register", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.listDeclarations.mockResolvedValue([pending, verified, refused]);
  });

  it("counts the trees, filters, opens a declaration and names the SNTBG", async () => {
    const onOpen = jest.fn();
    const view = render(<DeclarationsScreen onOpen={onOpen} />);
    await waitFor(() => expect(view.getByTestId("declaration-total")).toHaveTextContent("3"));
    expect(view.getByTestId("declaration-trees")).toHaveTextContent("9 pieds déclarés, dont 3 abattus");
    expect(view.getByTestId("declaration-role")).toHaveTextContent(/SNTBG/);
    expect(view.queryByText(/Autorisée|Autoriser/)).toBeNull();

    fireEvent.press(view.getByTestId("declaration-state-conforme"));
    expect(view.queryByTestId("declaration-41")).toBeNull();
    expect(view.getByText("3 sur 5 abattus")).toBeTruthy();
    fireEvent.press(view.getByTestId("declaration-type-FC"));
    fireEvent.press(view.getByTestId("declaration-39"));
    expect(onOpen).toHaveBeenCalledWith(39);
  });

  it("keeps a verified declaration readable, with its result and its reason", async () => {
    mocked.getInboxDetail.mockResolvedValue({
      id: 39,
      type: "declarations",
      label: "Déclaration n° 39",
      org_name: "Massaha",
      created_at: refused.created_at,
      authority: "Direction Provinciale",
      province_code: null,
      province_name: null,
      facts: [],
      checks: [],
      items: [{ label: "GA-1", detail: "Doussié", flags: ["cites_listed"] }],
      approve_label: "Conforme",
      blocking: false,
      result: { status: "rejetee", finished: false, motif: "Permis CITES à joindre", verified_at: "2026-12-02", verified_by: "Paul Nguema" },
    });
    const view = render(<DecisionScreen type="declarations" id={39} onBack={jest.fn()} onDecided={jest.fn()} />);
    await act(async () => undefined);
    expect(view.getByText("Non conforme")).toBeTruthy();
    expect(view.getByText("Permis CITES à joindre")).toBeTruthy();
    expect(view.getByText("CITES")).toBeTruthy();
    expect(view.queryByTestId("decision-approve")).toBeNull();
  });
});
