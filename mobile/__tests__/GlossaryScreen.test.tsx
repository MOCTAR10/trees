import { fireEvent, render } from "@testing-library/react-native";
import React from "react";
import { Dimensions } from "react-native";

import RoleHeader from "../src/components/RoleHeader";
import { FAQ_GROUPS } from "../src/data/about";
import { GLOSSARY, MORE_FLOWS } from "../src/data/glossary";
import GlossaryScreen from "../src/screens/GlossaryScreen";

describe("GlossaryScreen", () => {
  it("shows the log lifecycle, the file flow and AAC vs open project", () => {
    const { getByTestId, getByText } = render(<GlossaryScreen onBack={jest.fn()} />);
    fireEvent.press(getByTestId("glossary-view-flows"));
    expect(getByTestId("glossary-lifecycle")).toBeTruthy();
    expect(getByText("Transformé")).toBeTruthy();
    expect(getByTestId("glossary-file-flow")).toBeTruthy();
    expect(getByText("Projet ouvert")).toBeTruthy();
  });

  it("filters acronyms without accents or case", () => {
    const { getByText, getByTestId, queryByTestId } = render(<GlossaryScreen onBack={jest.fn()} />);
    expect(getByTestId("glossary-term-DME")).toBeTruthy();
    fireEvent.changeText(getByTestId("glossary-search"), "diametre minimum");
    expect(getByTestId("glossary-term-DME")).toBeTruthy();
    expect(queryByTestId("glossary-term-CFAD")).toBeNull();
    fireEvent.changeText(getByTestId("glossary-search"), "zzz");
    expect(getByText("Aucun résultat.")).toBeTruthy();
  });

  it("shows one family of words, and searches in all of them", () => {
    const { getByTestId, queryByTestId } = render(<GlossaryScreen onBack={jest.fn()} />);
    fireEvent.press(getByTestId("glossary-view-titres"));
    expect(getByTestId("glossary-term-CFAD")).toBeTruthy();
    expect(queryByTestId("glossary-term-DME")).toBeNull();
    fireEvent.changeText(getByTestId("glossary-search"), "encroue");
    expect(getByTestId("glossary-count")).toHaveTextContent("1 mot trouvé");
    expect(getByTestId("glossary-term-Encroué")).toBeTruthy();
    fireEvent.press(getByTestId("glossary-clear"));
    expect(getByTestId("glossary-term-CFAD")).toBeTruthy();
  });

  it("holds no word twice and nothing the app no longer does", () => {
    const terms = GLOSSARY.flatMap((s) => s.entries.map((e) => e.term));
    expect(new Set(terms).size).toBe(terms.length);
    expect(terms).not.toContain("PV");
    expect(JSON.stringify([GLOSSARY, MORE_FLOWS, FAQ_GROUPS])).not.toMatch(/coopérative|plaquette|procès-verbal|Clauses Contractuelles/i);
  });

  it("goes back", () => {
    const onBack = jest.fn();
    const { getByLabelText } = render(<GlossaryScreen onBack={onBack} />);
    fireEvent.press(getByLabelText("← Retour"));
    expect(onBack).toHaveBeenCalled();
  });
});

describe("RoleHeader on a phone", () => {
  it("keeps the Ministry on one line, the name on its own line, and labels the actions", () => {
    const spy = jest.spyOn(Dimensions, "get").mockReturnValue({ width: 360, height: 760, scale: 3, fontScale: 1 });
    const { getByTestId, getByLabelText, getByText } = render(
      <RoleHeader
        title="Foresterie"
        role="admin"
        roleLabel="Ministère"
        orgName="Paul Nguema"
        onOpenProfile={jest.fn()}
        onOpenProjects={jest.fn()}
      />,
    );
    expect(getByTestId("header-ministry").props.numberOfLines).toBe(1);
    expect(getByTestId("header-org")).toHaveTextContent("Paul Nguema");
    expect(getByLabelText("Profil")).toBeTruthy();
    expect(getByText("Profil")).toBeTruthy();
    expect(getByText("Projets")).toBeTruthy();
    spy.mockRestore();
  });
});
