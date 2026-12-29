import { fireEvent, render } from "@testing-library/react-native";
import React from "react";
import { Linking } from "react-native";

import AboutScreen from "../src/screens/AboutScreen";
import ProfileScreen from "../src/screens/ProfileScreen";

describe("AboutScreen", () => {
  it("presents the app, then answers the FAQ one question at a time", () => {
    const { getByText, getByTestId, queryByText } = render(<AboutScreen onBack={jest.fn()} />);
    expect(getByText("Pour qui")).toBeTruthy();
    fireEvent.press(getByText("Questions"));
    expect(getByText(/les scans s'enregistrent/)).toBeTruthy();
    fireEvent.press(getByTestId("faq-2"));
    expect(getByText(/Par le numéro de l'arbre/)).toBeTruthy();
    expect(queryByText(/les scans s'enregistrent/)).toBeNull();
  });
});

describe("AboutScreen — SNTBG", () => {
  it("presents Foresterie Numérique as the control tower of the Ministry over the SNTBG", () => {
    const { getByTestId, getByText, getAllByText } = render(<AboutScreen onBack={jest.fn()} />);
    expect(getByTestId("about-sntbg")).toBeTruthy();
    expect(getByText("Le suivi du SNTBG")).toBeTruthy();
    expect(getByText("API du Ministère")).toBeTruthy();
    expect(getByText("Code QR")).toBeTruthy();
    expect(getAllByText(/tour de contrôle du Ministère/).length).toBeGreaterThan(0);
    fireEvent.press(getByText("Questions"));
    expect(getByText("Quel est le lien avec le SNTBG ?")).toBeTruthy();
  });
});

describe("AboutScreen — texts", () => {
  it("lists the texts the app applies", () => {
    const { getByText } = render(<AboutScreen onBack={jest.fn()} />);
    fireEvent.press(getByText("Textes appliqués"));
    expect(getByText("Loi n° 016/01 du 31 décembre 2001")).toBeTruthy();
    expect(getByText("Arrêté n° 001/MEFPECCHF/CAB-M du 3 octobre 2023")).toBeTruthy();
  });
});

describe("AboutScreen — Green Leaves", () => {
  it("credits Green Leaves Gabon and offers a call to each contact", () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
    const { getByText, getByTestId, queryByTestId } = render(<AboutScreen onBack={jest.fn()} />);
    expect(getByText("Green Leaves Gabon")).toBeTruthy();
    expect(getByText("Sabine Anotho")).toBeTruthy();
    expect(getByText("077 52 37 17")).toBeTruthy();
    expect(getByText("Sidibe Moctar")).toBeTruthy();
    expect(getByText("077 72 44 99")).toBeTruthy();
    fireEvent.press(getByTestId("contact-sabine"));
    expect(open).toHaveBeenCalledWith("tel:077523717");
    expect(getByText("Responsable du projet")).toBeTruthy();
    expect(getByText("Conception, développement et direction technique")).toBeTruthy();
    fireEvent.press(getByTestId("contact-sidibe"));
    expect(open).toHaveBeenCalledWith("tel:077724499");
    fireEvent.press(getByTestId("link-web"));
    expect(open).toHaveBeenCalledWith("https://foresterie-app.greenleaves.ga");
    expect(queryByTestId("link-android")).toBeNull();
  });
});

describe("ProfileScreen", () => {
  it("shows the organisation and opens À propos", () => {
    const onOpen = jest.fn();
    const user = { id: 1, email: "a@b", role: "operator", first_name: "Jean", last_name: "Ndong" } as any;
    const { getByTestId } = render(
      <ProfileScreen user={user} onLogout={jest.fn()} onBack={jest.fn()} orgName="Bois du Haut-Ogooué" onOpen={onOpen} />,
    );
    expect(getByTestId("profile-org")).toHaveTextContent(/Bois du Haut-Ogooué/);
    fireEvent.press(getByTestId("profile-about"));
    expect(onOpen).toHaveBeenCalledWith("about");
  });
});
