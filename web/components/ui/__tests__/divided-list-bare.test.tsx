// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DividedList } from "../divided-list";

describe("DividedList bare", () => {
  it("marks a bare list (hairlines only) and leaves the framed one unmarked", () => {
    render(
      <>
        <DividedList as="div" bare data-testid="bare"><section>One</section><section>Two</section></DividedList>
        <DividedList data-testid="framed"><li>One</li></DividedList>
      </>,
    );
    const bare = screen.getByTestId("bare");
    expect(bare.tagName).toBe("DIV");
    expect(bare).toHaveClass("xs-divided");
    expect(bare).toHaveAttribute("data-bare", "");
    expect(screen.getByTestId("framed")).not.toHaveAttribute("data-bare");
    expect(screen.getByTestId("framed").tagName).toBe("UL");
  });
});
