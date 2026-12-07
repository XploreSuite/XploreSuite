// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardButton } from "../card";

describe("CardButton", () => {
  it("is one native button, named by all its content, drawn as an interactive card", () => {
    const onClick = vi.fn();
    render(
      <CardButton onClick={onClick}>
        <span>Low vision</span> <span>Bigger text</span>
      </CardButton>,
    );
    const button = screen.getByRole("button", { name: "Low vision Bigger text" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass("xs-card");
    expect(button).toHaveAttribute("data-interactive", "");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("is reachable and activated by the keyboard as a native button (Tab stop; Enter and Space are the browser's)", () => {
    const onClick = vi.fn();
    render(<CardButton onClick={onClick}><span>Motion</span></CardButton>);
    const button = screen.getByRole("button", { name: "Motion" });
    expect(button.tagName).toBe("BUTTON");
    expect(button).not.toHaveAttribute("tabindex");
    button.focus();
    expect(button).toHaveFocus();
    // jsdom does not turn a key press into a click; a native <button> does in every browser. The submit
    // default is off (type="button"), so Enter inside a form never submits it.
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("draws the interactive card's focus ring (styles/data.css)", () => {
    const css = readFileSync(path.resolve(__dirname, "../styles/data.css"), "utf8");
    expect(css).toMatch(/\.xs-card\[data-interactive\]:focus-visible[^{]*\{\s*outline:\s*2px solid var\(--xs-c-focus\)/);
  });

  it("turns the button's own font, alignment and padding off (styles/data.css)", () => {
    const css = readFileSync(path.resolve(__dirname, "../styles/data.css"), "utf8");
    expect(css).toMatch(/button\.xs-card\s*\{\s*font:\s*inherit;\s*text-align:\s*start;\s*padding:\s*0;\s*\}/);
  });
});
