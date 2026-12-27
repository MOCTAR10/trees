import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

import FilterPanel, { ActiveFilters } from "../src/screens/ministry/FilterPanel";
import { Option } from "../src/screens/ministry/filters";

const option = (key: string, label: string, over: Partial<Option> = {}): Option => ({ key, testID: `o-${key}`, label, count: 1, on: false, onPress: jest.fn(), ...over });
const companies = (n: number) => Array.from({ length: n }, (_, i) => option(String(i + 1), `Société ${i + 1}`));

describe("Panneau de filtres", () => {
  it("shows eight choices of a long list, the others on demand or by search, accents ignored", () => {
    const view = render(<FilterPanel sections={[{ title: "Société", options: [option("all", "Toutes", { on: true, count: 12 }), ...companies(11), option("12", "Énergie Bois", { count: 0 })] }]} />);
    expect(view.getByTestId("o-8")).toBeTruthy();
    expect(view.queryByTestId("o-9")).toBeNull();
    fireEvent.press(view.getByText("Voir les 4 autres"));
    expect(view.getByTestId("o-12")).toBeTruthy();
    fireEvent.press(view.getByText("Réduire la liste"));
    fireEvent.changeText(view.getByTestId("o-all-search"), "energie");
    expect(view.getByTestId("o-12")).toBeTruthy();
    expect(view.queryByTestId("o-1")).toBeNull();
  });

  it("shows a short register whole, zeros included", () => {
    const view = render(<FilterPanel sections={[{ title: "Nature", options: companies(10).map((o) => ({ ...o, count: 0 })) }]} />);
    expect(view.getByTestId("o-10")).toBeTruthy();
    expect(view.queryByText(/Voir/)).toBeNull();
  });

  it("keeps the choice in use in sight, with what depends on it, and names it once folded", () => {
    const list = companies(12);
    list[11] = option("12", "Société 12", { on: true, children: [option("a1", "AAC 2026-1")] });
    const view = render(<FilterPanel sections={[{ title: "Société", options: list }]} />);
    expect(view.getByTestId("o-12")).toBeTruthy();
    fireEvent.press(view.getByTestId("o-a1"));
    expect(list[11].children?.[0].onPress).toHaveBeenCalled();
    fireEvent.press(view.getByLabelText("Société"));
    expect(view.queryByTestId("o-12")).toBeNull();
    expect(view.getByText("Société 12")).toBeTruthy();
  });

  it("takes a filter away from its tag", () => {
    const onRemove = jest.fn();
    const view = render(<ActiveFilters filters={[{ key: "org", label: "Bois SA", onRemove }]} />);
    fireEvent.press(view.getByTestId("active-org"));
    expect(onRemove).toHaveBeenCalled();
  });
});
