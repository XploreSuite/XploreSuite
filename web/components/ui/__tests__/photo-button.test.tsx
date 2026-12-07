// SPDX-License-Identifier: AGPL-3.0-only
import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PhotoButton } from "../photo-button";

describe("PhotoButton", () => {
  it("is a button named by its label, with the veil hidden from screen readers", () => {
    const onClick = vi.fn();
    render(<PhotoButton label="Upload photo" veilLabel="Change" onClick={onClick}><span data-testid="avatar" /></PhotoButton>);
    const button = screen.getByRole("button", { name: "Upload photo" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("title", "Upload photo");
    expect(button).toContainElement(screen.getByTestId("avatar"));
    const veil = button.querySelector(".xs-photo-btn-veil");
    expect(veil).toHaveAttribute("aria-hidden", "true");
    expect(veil).toHaveTextContent("Change");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("forwards its ref and can be disabled while a photo is read", () => {
    const ref = createRef<HTMLButtonElement>();
    const onClick = vi.fn();
    render(<PhotoButton ref={ref} label="Upload photo" disabled onClick={onClick}><span /></PhotoButton>);
    expect(ref.current).toBe(screen.getByRole("button", { name: "Upload photo" }));
    expect(ref.current).toBeDisabled();
    fireEvent.click(ref.current!);
    expect(onClick).not.toHaveBeenCalled();
  });
});
