// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "../field";
import { PasswordInput } from "../password-input";

describe("PasswordInput", () => {
  it("is named by its Field, hidden at first, and its button shows and hides the text", () => {
    render(
      <Field label="Current password" hint="The one you sign in with">
        <PasswordInput defaultValue="secret" showLabel="Show password" hideLabel="Hide password" />
      </Field>,
    );
    const input = screen.getByLabelText("Current password");
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveClass("xs-input");
    expect(input).toHaveAccessibleDescription("The one you sign in with");
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(input).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sits in the library's input wrap with a trailing slot, and disables its button with the field", () => {
    const { container } = render(<PasswordInput disabled aria-label="Password" showLabel="Show" hideLabel="Hide" />);
    const wrap = container.querySelector('[data-slot="password-input"]');
    expect(wrap).toHaveClass("xs-input-wrap");
    expect(wrap).toHaveAttribute("data-has-trail");
    expect(wrap?.querySelector('[data-slot="trail"] button')).toBeDisabled();
  });
});
