import { act, fireEvent, render } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");

import AccountsScreen from "../src/screens/ministry/AccountsScreen";

const mocked = client as jest.Mocked<typeof client>;

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const account = (id: number, over: Partial<client.AdminUser> = {}): client.AdminUser => ({
  id,
  email: `u${id}@x`,
  display_name: `Compte ${id}`,
  role: "operator",
  is_active: true,
  company_id: null,
  organization_id: 7,
  organization_name: "Bois du Nord",
  ...over,
});

const USERS = [
  account(1, { role: "admin", organization_id: null, organization_name: null }),
  account(4),
  account(5, { organization_id: null, organization_name: null }),
  account(6, { is_active: false }),
];

describe("Comptes utilisateurs", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.listUsers.mockResolvedValue(USERS);
    mocked.getOrganisationDirectory.mockResolvedValue([
      { id: 7, name: "Bois du Nord", org_type: "entreprise", profile_label: "Exploitant" } as client.OrganisationEntry,
    ]);
    mocked.getMe.mockResolvedValue({ id: 1 } as client.AuthUser);
    mocked.updateUser.mockResolvedValue(account(4));
  });

  it("filters by state and finds an account by its organisation", async () => {
    const view = render(<AccountsScreen />);
    await flush();
    fireEvent.press(view.getByTestId("account-state-off"));
    expect(view.queryByTestId("account-4")).toBeNull();
    expect(view.getByTestId("account-6")).toBeTruthy();
    fireEvent.press(view.getByTestId("account-state-off"));
    fireEvent.changeText(view.getByTestId("account-search"), "bois du nord");
    expect(view.getByTestId("account-4")).toBeTruthy();
    expect(view.queryByTestId("account-5")).toBeNull();
  });

  it("suspends an account, never one's own", async () => {
    const view = render(<AccountsScreen />);
    await flush();
    fireEvent.press(view.getByTestId("account-4"));
    fireEvent.press(view.getByTestId("account-access"));
    expect(mocked.updateUser).not.toHaveBeenCalled();
    expect(view.getByText("Confirmer la suspension")).toBeTruthy();
    fireEvent.press(view.getByTestId("account-access"));
    await flush();
    expect(mocked.updateUser).toHaveBeenCalledWith(4, { is_active: false });
    fireEvent.press(view.getByTestId("account-close"));
    fireEvent.press(view.getByTestId("account-1"));
    expect(view.queryByTestId("account-access")).toBeNull();
  });

  it("corrects an account and shows why the server refuses", async () => {
    const view = render(<AccountsScreen />);
    await flush();
    fireEvent.press(view.getByTestId("account-4"));
    expect(view.getByTestId("account-last-login")).toHaveTextContent(/Aucune enregistrée/);
    fireEvent.press(view.getByTestId("account-edit"));
    fireEvent.changeText(view.getByTestId("account-edit-first"), "Nzé");
    fireEvent.changeText(view.getByTestId("account-edit-last"), "Obiang");
    fireEvent.changeText(view.getByTestId("account-edit-email"), "pas une adresse");
    fireEvent.press(view.getByTestId("account-edit-save"));
    expect(mocked.updateUser).not.toHaveBeenCalled();
    fireEvent.changeText(view.getByTestId("account-edit-email"), "nze@x.ga");
    fireEvent.press(view.getByTestId("account-edit-role-company"));
    mocked.updateUser.mockRejectedValueOnce(new Error("Cette adresse e-mail est déjà utilisée"));
    fireEvent.press(view.getByTestId("account-edit-save"));
    await flush();
    expect(view.getByText("Cette adresse e-mail est déjà utilisée")).toBeTruthy();
    expect(mocked.updateUser).toHaveBeenCalledWith(
      4,
      expect.objectContaining({ display_name: "Nzé Obiang", email: "nze@x.ga", role: "company" }),
    );
  });

  it("links an account without organisation", async () => {
    const view = render(<AccountsScreen />);
    await flush();
    fireEvent.press(view.getByTestId("account-5"));
    fireEvent.press(view.getByTestId("org-pick-7"));
    fireEvent.press(view.getByTestId("account-link"));
    await flush();
    expect(mocked.updateUser).toHaveBeenCalledWith(5, { organization_id: 7 });
  });

  it("creates an agent only inside an organisation", async () => {
    mocked.createOrganisationAccount.mockResolvedValue({ id: 20, email: "agent@x.ga", display_name: "Nzé Obiang" });
    const view = render(<AccountsScreen />);
    await flush();
    fireEvent.press(view.getByTestId("account-new"));
    fireEvent.changeText(view.getByTestId("account-create-first"), "Nzé");
    fireEvent.changeText(view.getByTestId("account-create-last"), "Obiang");
    fireEvent.changeText(view.getByTestId("account-create-email"), "agent@x.ga");
    fireEvent.changeText(view.getByTestId("account-create-password"), "Secret123");
    fireEvent.press(view.getByTestId("account-create-submit"));
    await flush();
    expect(mocked.createOrganisationAccount).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId("org-pick-7"));
    fireEvent.press(view.getByTestId("account-create-submit"));
    await flush();
    expect(mocked.createOrganisationAccount).toHaveBeenCalledWith(7, expect.objectContaining({ email: "agent@x.ga", role: "operator" }));
  });
});
