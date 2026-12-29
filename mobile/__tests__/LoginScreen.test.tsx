import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");

import { fr } from "../src/i18n/fr";
import LoginScreen from "../src/screens/LoginScreen";

const mockWindow = { width: 400, height: 860, scale: 1, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const mocked = client as jest.Mocked<typeof client>;

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
  });

describe("LoginScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockWindow, { width: 400, height: 860 });
  });

  it("signs in and returns the session after email verification", async () => {
    mocked.checkEmail.mockResolvedValue({
      role: "admin",
      display_name: "Administrateur",
      organization: null,
      organization_type: null,
    });
    mocked.login.mockResolvedValue({
      access_token: "token-1",
      token_type: "bearer",
      expires_in: 3600,
      role: "admin",
      display_name: "Administrateur",
    });
    mocked.getMe.mockResolvedValue({
      id: 1,
      email: "admin@x.com",
      display_name: "Administrateur",
      role: "admin",
      is_active: true,
      company_id: null,
    });

    const onLogin = jest.fn();
    const { getByPlaceholderText, getByTestId, getByText, getByLabelText } = render(
      <LoginScreen onLogin={onLogin} />,
    );

    fireEvent.changeText(getByPlaceholderText("Adresse e-mail"), "admin@x.com");
    fireEvent.press(getByTestId("verify-button"));
    await flush();
    expect(mocked.checkEmail).toHaveBeenCalledWith("admin@x.com");
    expect(getByText(/Espace/)).toBeTruthy();

    fireEvent.changeText(getByPlaceholderText("Mot de passe"), "secret");
    fireEvent.press(getByText("Se connecter"));
    await flush();

    expect(mocked.login).toHaveBeenCalledWith("admin@x.com", "secret");
    expect(onLogin).toHaveBeenCalledWith({
      token: "token-1",
      user: expect.objectContaining({ role: "admin" }),
    });
  });

  it("shows the linked company when the operator is attached to one", async () => {
    mocked.checkEmail.mockResolvedValue({
      role: "operator",
      display_name: "Jean",
      organization: "Green Leave SARL",
      organization_type: "company",
    });

    const { getByPlaceholderText, getByTestId, getByText } = render(
      <LoginScreen onLogin={jest.fn()} />,
    );
    fireEvent.changeText(getByPlaceholderText("Adresse e-mail"), "jean@x.com");
    fireEvent.press(getByTestId("verify-button"));
    await flush();

    expect(getByText(/Agent de terrain/)).toBeTruthy();
    expect(getByText(/Green Leave SARL/)).toBeTruthy();
  });

  it("tells a suspended account and a lost connection from an unknown address", async () => {
    for (const [status, text] of [[403, fr.auth.suspended], [undefined, fr.auth.unreachable]] as const) {
      mocked.checkEmail.mockRejectedValueOnce(Object.assign(new Error("x"), { status }));
      const view = render(<LoginScreen onLogin={jest.fn()} />);
      fireEvent.changeText(view.getByPlaceholderText("Adresse e-mail"), "a@x.ga");
      fireEvent.press(view.getByTestId("verify-button"));
      await waitFor(() => expect(view.getByText(text)).toBeTruthy());
      view.unmount();
    }
  });

  it("shows a not-found error when the email is unknown", async () => {
    mocked.checkEmail.mockRejectedValue(Object.assign(new Error("404"), { status: 404 }));

    const { getByPlaceholderText, getByTestId, getByText } = render(<LoginScreen onLogin={jest.fn()} />);
    fireEvent.changeText(getByPlaceholderText("Adresse e-mail"), "ghost@x.com");
    fireEvent.press(getByTestId("verify-button"));
    await flush();

    expect(getByText("Aucun compte associé à cette adresse.")).toBeTruthy();
  });

  it("shows an error when credentials fail", async () => {
    mocked.checkEmail.mockResolvedValue({
      role: "admin",
      display_name: "Administrateur",
      organization: null,
      organization_type: null,
    });
    mocked.login.mockRejectedValue(new Error("401"));

    const { getByPlaceholderText, getByTestId, getByText } = render(<LoginScreen onLogin={jest.fn()} />);
    fireEvent.changeText(getByPlaceholderText("Adresse e-mail"), "admin@x.com");
    fireEvent.press(getByTestId("verify-button"));
    await flush();

    fireEvent.changeText(getByPlaceholderText("Mot de passe"), "wrong");
    fireEvent.press(getByText("Se connecter"));
    await flush();

    expect(getByText("Connexion impossible. Vérifiez vos identifiants.")).toBeTruthy();
  });

  it("on a computer, checks the address, then lets the user change it", async () => {
    Object.assign(mockWindow, { width: 1440, height: 900 });
    mocked.checkEmail.mockResolvedValue({ role: "admin", display_name: "Administrateur", organization: null, organization_type: null });
    const { getByText, getByLabelText, getByTestId, queryByText } = render(<LoginScreen onLogin={jest.fn()} />);
    fireEvent.changeText(getByLabelText("Adresse e-mail"), "admin@x.com");
    fireEvent.press(getByTestId("verify-button"));
    await flush();
    expect(getByText("Se connecter")).toBeTruthy();
    fireEvent.press(getByTestId("change-email"));
    expect(queryByText("Se connecter")).toBeNull();
    expect(getByLabelText("Adresse e-mail").props.value).toBe("admin@x.com");
  });
});
