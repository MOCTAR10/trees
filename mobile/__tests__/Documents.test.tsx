import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import DecisionScreen from "../src/screens/ministry/DecisionScreen";
import DocumentsScreen from "../src/screens/ministry/DocumentsScreen";

const mocked = client as jest.Mocked<typeof client>;

const entry: client.DocumentEntry = {
  id: 1,
  scope_type: "company",
  doc_type: "agrement_exploitation",
  label: "Agrément exploitation",
  reference: "AGR-1",
  issued_at: null,
  expires_at: null,
  created_at: "2026-01-01T00:00:00Z",
  status: "soumis",
  finished: false,
  authority: "DGF",
  org_id: 10,
  org_name: "Bois SA",
  title_label: null,
  place_label: null,
  has_file: false,
};
const plan: client.DocumentEntry = {
  ...entry,
  id: 2,
  scope_type: "title",
  label: "Plan d'Aménagement",
  reference: "PA-1",
  status: "complement",
  org_id: 11,
  org_name: "Nyanga Bois",
  title_label: "CFAD · NY-07",
  has_file: true,
};
const step: client.DocumentEntry = { ...plan, id: 3, label: "Autorisation d'exploration", status: "expire", finished: true, expires_at: "2023-08-08" };
const lapsed: client.DocumentEntry = { ...plan, id: 4, scope_type: "company", label: "Quittance", status: "expire", expires_at: "2020-01-01" };

describe("Documents register", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.getDocumentsRegister.mockResolvedValue([entry, plan, step, lapsed]);
  });

  it("filters by state, object and text, and opens a document", async () => {
    const onOpen = jest.fn();
    const onFilters = jest.fn();
    const view = render(<DocumentsScreen onOpen={onOpen} onFilters={onFilters} />);
    await waitFor(() => expect(view.getByTestId("document-total")).toHaveTextContent("4"));
    expect(view.getByText("Fichier non joint")).toBeTruthy();

    fireEvent.press(view.getByTestId("document-state-corriger"));
    expect(view.getByTestId("document-2")).toBeTruthy();
    expect(view.queryByTestId("document-1")).toBeNull();
    expect(onFilters).toHaveBeenLastCalledWith({ scope: null, state: "corriger" });

    fireEvent.press(view.getByTestId("document-scope-company"));
    expect(onFilters).toHaveBeenLastCalledWith({ scope: "company", state: "corriger" });
    expect(view.getByTestId("document-empty")).toBeTruthy();
    fireEvent.press(view.getByTestId("empty-clear"));
    expect(onFilters).toHaveBeenLastCalledWith({ scope: null, state: null });
    expect(view.getByTestId("document-1")).toBeTruthy();

    fireEvent.changeText(view.getByTestId("document-search"), "ny-07");
    expect(view.queryByTestId("document-1")).toBeNull();
    fireEvent.press(view.getByTestId("document-2"));
    expect(onOpen).toHaveBeenCalledWith(2);
  });

  it("does not count a finished provisional step as expired", async () => {
    const view = render(<DocumentsScreen onOpen={jest.fn()} initialFilters={{ scope: null, state: "expire" }} />);
    await waitFor(() => expect(view.getByTestId("document-4")).toBeTruthy());
    expect(view.queryByTestId("document-3")).toBeNull();
  });

  it("shows the result of a verified document, without asking for a decision", async () => {
    mocked.getInboxDetail.mockResolvedValue({
      id: 2,
      type: "documents",
      label: plan.label,
      org_name: plan.org_name,
      created_at: plan.created_at,
      authority: "DGF",
      province_code: null,
      province_name: null,
      facts: [],
      checks: [],
      items: [],
      approve_label: "Conforme",
      can_complement: true,
      blocking: false,
      result: { status: "complement", finished: false, motif: "Joindre la carte", verified_at: "2026-12-01", verified_by: "Paul Nguema" },
    });
    const view = render(<DecisionScreen type="documents" id={2} onBack={jest.fn()} onDecided={jest.fn()} />);
    await act(async () => undefined);
    expect(view.getByTestId("decision-result")).toHaveTextContent(/Complément demandé.*par Paul Nguema.*Joindre la carte/);
    expect(view.queryByTestId("decision-approve")).toBeNull();
    expect(view.queryByTestId("decision-reject")).toBeNull();
  });
});
