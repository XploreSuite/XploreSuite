// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Chip } from "../chip";

describe("Chip invalid", () => {
  it("a filter chip in error carries data-invalid and aria-invalid, and stays a toggle", () => {
    render(<Chip selected={false} invalid aria-describedby="err">Suppliers</Chip>);
    const chip = screen.getByRole("button", { name: "Suppliers" });
    expect(chip).toHaveAttribute("data-invalid", "");
    expect(chip).toHaveAttribute("aria-invalid", "true");
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(chip).toHaveAttribute("aria-describedby", "err");
  });

  it("no invalid attributes by default", () => {
    render(<Chip selected>Paid</Chip>);
    const chip = screen.getByRole("button", { name: "Paid" });
    expect(chip).not.toHaveAttribute("data-invalid");
    expect(chip).not.toHaveAttribute("aria-invalid");
  });

  it("static and removable chips take it too", () => {
    const { container } = render(
      <>
        <Chip invalid>Static</Chip>
        <Chip invalid onRemove={() => {}}>Removable</Chip>
      </>,
    );
    expect(container.querySelectorAll(".xs-chip[data-invalid]")).toHaveLength(2);
  });
});
