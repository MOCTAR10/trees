import { render, screen, within } from "@testing-library/react-native";
import React from "react";

import LinkedDocuments from "../src/components/LinkedDocuments";

const base = { legal_ref: "Loi 016/01 art. 110", reference: null };

describe("LinkedDocuments", () => {
  it("shows what a document rests on, its state and the article", async () => {
    await render(
      <LinkedDocuments
        links={{
          requires: [{ ...base, code: "plan_amenagement", label: "Plan d'Aménagement", status: "manquant", satisfied: false }],
          required_by: [{ ...base, code: "plan_gestion", label: "Plan de Gestion", status: "valide" }],
        }}
      />,
    );
    const row = within(screen.getByTestId("link-plan_amenagement"));
    expect(row.getByText("Manquant")).toBeTruthy();
    expect(row.getByText("Loi 016/01 art. 110")).toBeTruthy();
    expect(screen.getByText("En dépendent")).toBeTruthy();
    expect(screen.getByTestId("link-plan_gestion")).toBeTruthy();
  });

  it("stays out of the way when nothing is linked", async () => {
    await render(<LinkedDocuments links={{ requires: [], required_by: [] }} />);
    expect(screen.queryByTestId("linked-documents")).toBeNull();
  });
});
