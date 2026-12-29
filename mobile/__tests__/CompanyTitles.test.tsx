import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");
jest.mock("../src/utils/pickProof", () => ({ pickProof: jest.fn(async () => ({ name: "acte.pdf", blob: {} })) }));

import CompanyTitles from "../src/components/CompanyTitles";

const mocked = client as jest.Mocked<typeof client>;

describe("CompanyTitles", () => {
  beforeEach(() => jest.clearAllMocks());

  it("drills from a title to its UFA and AAC, then submits a PAO", async () => {
    mocked.listTitles.mockResolvedValue([
      {
        id: 30,
        title_type: "CFAD",
        reference: "T-1",
        surface_ha: 5000,
        status: "actif",
        created_at: "now",
      },
    ]);
    mocked.listUnits.mockResolvedValue([
      {
        id: 60,
        title_id: 30,
        label: "UFA-1",
        surface_ha: 100,
        plan_amenagement_ref: null,
        created_at: "now",
      },
    ]);
    mocked.listAacs.mockResolvedValue([
      {
        id: 40,
        ufa_id: 60,
        label: "AAC-2026",
        campaign_year: 2026,
        surface_ha: 10,
        possibility_m3: 100,
        origin: "plan_amenagement",
        status: "prepare",
        pao_reference: null,
      },
    ]);
    mocked.actOnAac.mockResolvedValue({ id: 40, status: "soumis" });

    const { getByText, getByTestId } = render(<CompanyTitles />);
    await waitFor(() => expect(getByText("CFAD · T-1")).toBeTruthy());

    await waitFor(() => expect(getByText(/UFA-1/)).toBeTruthy());

    await waitFor(() => expect(getByText("AAC-2026")).toBeTruthy());

    fireEvent.press(getByTestId("pao-40"));
    fireEvent.changeText(getByTestId("pao-reference"), "PAO-1");
    fireEvent.press(getByTestId("pao-submit"));
    expect(getByText("Joignez le document (PDF ou photo).")).toBeTruthy();
    fireEvent.press(getByTestId("pao-file"));
    await waitFor(() => expect(getByText("acte.pdf")).toBeTruthy());
    fireEvent.press(getByTestId("pao-submit"));

    await waitFor(() =>
      expect(mocked.actOnAac).toHaveBeenCalledWith(40, {
        action: "soumettre_pao",
        pao_reference: "PAO-1",
      }),
    );
    await waitFor(() => expect(mocked.attachProofFile).toHaveBeenCalledWith("pao", 40, expect.objectContaining({ name: "acte.pdf" })));
  });

  it("requests a new title", async () => {
    mocked.listTitles.mockResolvedValue([]);
    mocked.requestTitle.mockResolvedValue({
      id: 31,
      title_type: "PFA",
      reference: "NEW-1",
      surface_ha: 200,
      status: "demande",
      created_at: "now",
    });

    const { getByText, getByTestId } = render(<CompanyTitles />);
    await waitFor(() => expect(getByText("Aucun titre enregistré.")).toBeTruthy());

    fireEvent.press(getByTestId("new-title"));
    fireEvent.changeText(getByTestId("title-reference"), "NEW-1");
    fireEvent.press(getByTestId("title-file"));
    await waitFor(() => expect(getByText("acte.pdf")).toBeTruthy());
    fireEvent.press(getByTestId("title-submit"));

    await waitFor(() => expect(mocked.requestTitle).toHaveBeenCalledTimes(1));
    expect(mocked.requestTitle).toHaveBeenCalledWith(
      expect.objectContaining({ title_type: "CFAD", reference: "NEW-1", zone: "permanent" }),
    );
  });

  it("derives the domain from the title type and shows its surface guideline", async () => {
    mocked.listTitles.mockResolvedValue([]);
    mocked.requestTitle.mockClear();
    const { getByText, getByTestId } = render(<CompanyTitles />);
    await waitFor(() => expect(getByText("Aucun titre enregistré.")).toBeTruthy());
    fireEvent.press(getByTestId("new-title"));
    expect(getByTestId("title-zone").props.children).toMatch(/permanent/);
    fireEvent.press(getByText("FC"));
    expect(getByTestId("title-type-name").props.children).toBe("Forêt communautaire");
    expect(getByTestId("title-zone").props.children).toMatch(/rural/);
    expect(getByTestId("title-surface-hint").props.children).toMatch(/5 000 ha/);
    fireEvent.changeText(getByTestId("title-reference"), "FC-1");
    fireEvent.press(getByTestId("title-file"));
    await waitFor(() => expect(getByText("acte.pdf")).toBeTruthy());
    fireEvent.press(getByTestId("title-submit"));
    await waitFor(() =>
      expect(mocked.requestTitle).toHaveBeenCalledWith(expect.objectContaining({ title_type: "FC", zone: "rural" })),
    );
  });

  it("shows why a title was refused, and why the server refuses a PAO", async () => {
    const title = { id: 30, title_type: "PFA" as const, reference: "P-1", surface_ha: null, created_at: "now" };
    mocked.listTitles.mockResolvedValue([{ ...title, status: "rejete", decision_motif: "Inventaire manquant" }]);
    mocked.listUnits.mockResolvedValue([{ id: 60, title_id: 30, label: "UFA-1", surface_ha: null, plan_amenagement_ref: null } as never]);
    mocked.listAacs.mockResolvedValue([
      { id: 40, ufa_id: 60, label: "AAC-1", campaign_year: null, surface_ha: null, possibility_m3: null, origin: "plan_amenagement", status: "prepare", pao_reference: null },
    ]);
    mocked.actOnAac.mockRejectedValue(new Error('AAC 409: {"detail":"Trois AAC sont déjà ouvertes"}'));
    const view = render(<CompanyTitles />);
    expect(await view.findByText("Motif : Inventaire manquant")).toBeTruthy();
    fireEvent.press(await view.findByTestId("pao-40"));
    fireEvent.changeText(view.getByTestId("pao-reference"), "PAO-1");
    fireEvent.press(view.getByTestId("pao-file"));
    await view.findByText("acte.pdf");
    fireEvent.press(view.getByTestId("pao-submit"));
    expect(await view.findByText("Trois AAC sont déjà ouvertes")).toBeTruthy();
  });

  it("offers only the types of title the profile permits", async () => {
    mocked.listTitles.mockResolvedValue([]);
    const organization = { profile_label: "Exploitant forestier", allowed_title_types: ["CFAD", "PFA", "PGG"], is_national: false };
    mocked.myOrganization.mockResolvedValue({ organization, checklist: [] } as never);
    const view = render(<CompanyTitles />);
    await waitFor(() => expect(mocked.myOrganization).toHaveBeenCalled());
    fireEvent.press(await view.findByTestId("new-title"));
    expect(view.getByText("CFAD")).toBeTruthy();
    expect(view.queryByText("PFA")).toBeNull();
    expect(view.queryByText("FC")).toBeNull();
    expect(view.getByTestId("title-types-note")).toBeTruthy();
  });

  it("offers no request when the profile permits no title", async () => {
    mocked.listTitles.mockResolvedValue([]);
    const organization = { profile_label: "Négoce / Export", allowed_title_types: [], is_national: null };
    mocked.myOrganization.mockResolvedValue({ organization, checklist: [] } as never);
    const view = render(<CompanyTitles />);
    expect(await view.findByText(/ne permet pas de demander un titre/)).toBeTruthy();
    expect(view.queryByTestId("new-title")).toBeNull();
  });
});
