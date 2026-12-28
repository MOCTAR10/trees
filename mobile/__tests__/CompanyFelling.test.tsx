import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import CompanyFelling from "../src/components/CompanyFelling";

const mocked = client as jest.Mocked<typeof client>;
const aac = {
  id: 1,
  label: "AAC 2026-1",
  status: "ouvert",
  campaign_year: 2026,
  ufa_label: "UFA 1",
  title_id: 5,
  title_type: "CFAD",
  title_reference: "CFAD-01",
  blocker: null,
  authorization: null,
  to_fell: 12,
  kept: 3,
  felled: 1,
};

const card = { id: 1, label: "AAC 2026-1", status: "ouvert", campaign_year: 2026, ufa_label: "UFA 1", title_reference: "CFAD-01", trees: 16, measured: 4 };
const agent = (id: number, display_name: string, is_active = true) => ({ id, display_name, is_active }) as client.CompanyAgent;

describe("CompanyFelling", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.listAacTeams.mockResolvedValue([]);
    mocked.listMyAgents.mockResolvedValue([]);
  });

  it("lets the company choose the agents of an AAC and shows its one progress", async () => {
    mocked.listProofFiles.mockResolvedValue([]);
    mocked.listFellingAacOptions.mockResolvedValue([aac]);
    mocked.listMyAgents.mockResolvedValue([agent(15, "Nzé Obiang"), agent(16, "Ada Mba"), agent(17, "Parti", false)]);
    mocked.listAacTeams
      .mockResolvedValueOnce([{ ...card, team: [{ user_id: 15, display_name: "Nzé Obiang" }] }])
      .mockResolvedValue([{ ...card, team: [{ user_id: 16, display_name: "Ada Mba" }] }]);
    mocked.setAacTeam.mockResolvedValue(undefined);
    const onOpenAac = jest.fn();
    const view = render(<CompanyFelling onImport={jest.fn()} onFollow={jest.fn()} onOpenAac={onOpenAac} />);
    await waitFor(() => expect(view.getByTestId("aac-team-1")).toHaveTextContent(/Équipe · 1 agent4\/16 arbres mesurésNzé Obiang/));
    fireEvent.press(view.getByTestId("aac-open-1"));
    expect(onOpenAac).toHaveBeenCalledWith(1);
    fireEvent.press(view.getByTestId("team-edit-1"));
    expect(view.queryByTestId("team-1-agent-17")).toBeNull();
    expect(view.getByTestId("team-1-agent-15").props.accessibilityState).toEqual({ checked: true });
    fireEvent.press(view.getByTestId("team-1-agent-15"));
    fireEvent.press(view.getByTestId("team-1-agent-16"));
    fireEvent.press(view.getByTestId("team-save-1"));
    await waitFor(() => expect(view.getByTestId("aac-team-1")).toHaveTextContent(/Ada Mba/));
    expect(mocked.setAacTeam).toHaveBeenCalledWith(1, [16]);
  });

  it("shows each AAC with its trees; the felling book only once trees are cut", async () => {
    mocked.listProofFiles.mockResolvedValue([]);
    mocked.listFellingAacOptions.mockResolvedValue([
      aac,
      { ...aac, id: 2, label: "AAC 2026-2", blocker: "no_authorization", to_fell: 0, kept: 0, felled: 0 },
    ]);
    const onImport = jest.fn();
    const onFollow = jest.fn();
    const view = render(<CompanyFelling onImport={onImport} onFollow={onFollow} onOpenAac={jest.fn()} />);
    await waitFor(() => expect(view.getByTestId("felling-aac-1")).toHaveTextContent(/12 à abattre · 3 à préserver · 1 abattu/));
    expect(view.getByTestId("felling-log-1")).toBeTruthy();
    expect(view.getByTestId("felling-aac-2")).toHaveTextContent(/Abattage bloqué.*Aucune autorisation valable.*Aucun arbre inventorié/);
    expect(view.queryByTestId("felling-log-2")).toBeNull();
    expect(mocked.listProofFiles).toHaveBeenCalledWith("aac_felling_log", 1);
    fireEvent.press(view.getByTestId("import-inventory"));
    fireEvent.press(view.getByTestId("felling-follow"));
    expect(onImport).toHaveBeenCalled();
    expect(onFollow).toHaveBeenCalled();
  });
});
