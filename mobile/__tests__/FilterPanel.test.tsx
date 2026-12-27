import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

import FilterPanel, { ActiveFilters } from "../src/screens/ministry/FilterPanel";
import { Option } from "../src/screens/ministry/filters";

const option = (key: string, label: string, over: Partial<Option> = {}): Option => ({ key, testID: `o-${key}`, label, count: 1, on: false, onPress: jest.fn(), ...over });
const companies = (n: number) => Array.from({ length: n }, (_, i) => option(String(i + 1), `Société ${i + 1}`));

describe("Panneau de filtres", () => {
  it("shows six choices, the others on demand or by search, accents ignored", () => {
    const view = render(<FilterPanel sections={[{ title: "Société", options: [option("all", "Toutes", { on: true, count: 9 }), ...companies(8), option("9", "Énergie Bois")] }]} />);
    expect(view.getByTestId("o-6")).toBeTruthy();
    expect(view.queryByTestId("o-7")).toBeNull();
    fireEvent.press(view.getByText("Voir les 3 autres"));
    expect(view.getByTestId("o-9")).toBeTruthy();
    fireEvent.press(view.getByText("Réduire la liste"));
    fireEvent.changeText(view.getByTestId("o-all-search"), "energie");
    expect(view.getByTestId("o-9")).toBeTruthy();
    expect(view.queryByTestId("o-1")).toBeNull();
  });

  it("keeps the choice in use in sight, with what depends on it, and names it once folded", () => {
    const list = companies(8);
    list[7] = option("8", "Société 8", { on: true, children: [option("a1", "AAC 2026-1")] });
    const view = render(<FilterPanel sections={[{ title: "Société", options: list }]} />);
    expect(view.getByTestId("o-8")).toBeTruthy();
    fireEvent.press(view.getByTestId("o-a1"));
    expect(list[7].children?.[0].onPress).toHaveBeenCalled();
    fireEvent.press(view.getByLabelText("Société"));
    expect(view.queryByTestId("o-8")).toBeNull();
    expect(view.getByText("Société 8")).toBeTruthy();
  });

  it("takes a filter away from its tag", () => {
    const onRemove = jest.fn();
    const view = render(<ActiveFilters filters={[{ key: "org", label: "Bois SA", onRemove }]} />);
    fireEvent.press(view.getByTestId("active-org"));
    expect(onRemove).toHaveBeenCalled();
  });
});
