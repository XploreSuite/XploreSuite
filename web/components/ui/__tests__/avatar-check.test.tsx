// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AvatarCheck } from "../avatar-check";

describe("AvatarCheck", () => {
  it("is a named checkbox that reports its state", () => {
    const { rerender } = render(<AvatarCheck checked={false} label="Select Rajesh Pillai"><span>RP</span></AvatarCheck>);
    const box = screen.getByRole("checkbox", { name: "Select Rajesh Pillai" });
    expect(box).not.toBeChecked();
    expect(box).toHaveClass("xs-avatar-check");
    expect(box).toHaveAttribute("type", "button");
    rerender(<AvatarCheck checked label="Select Rajesh Pillai"><span>RP</span></AvatarCheck>);
    expect(box).toBeChecked();
  });

  it("toggles on click and passes the event (shift-click ranges); a native button, so Space and Enter click it", () => {
    const onClick = vi.fn();
    render(<AvatarCheck checked={false} label="Select" onClick={onClick}><span>AK</span></AvatarCheck>);
    const box = screen.getByRole("checkbox");
    fireEvent.click(box, { shiftKey: true });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0].shiftKey).toBe(true);
    expect(box.tagName).toBe("BUTTON");
    box.focus();
    expect(box).toHaveFocus();
  });

  it("draws the tick as decoration, outside the name", () => {
    const { container } = render(<AvatarCheck checked label="Select"><span>PM</span></AvatarCheck>);
    const mark = container.querySelector(".xs-avatar-check-mark");
    expect(mark).toHaveAttribute("aria-hidden", "true");
  });

  it("is disabled when asked", () => {
    render(<AvatarCheck checked={false} label="Select" disabled><span>PM</span></AvatarCheck>);
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });
});
