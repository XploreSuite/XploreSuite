// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ResultRow, ResultTitle, ResultsBar, ResultsBlock, ResultsTitle, ScoreBars } from "../results-block";

describe("ResultsBlock parts", () => {
  it("a group title is a toggle button with its count", () => {
    const onClick = vi.fn();
    render(<ResultsTitle aria-pressed={false} count={3} onClick={onClick}>CRM</ResultsTitle>);
    const title = screen.getByRole("button", { name: /^CRM/ });
    expect(title).toHaveClass("xs-results-title");
    expect(title).toHaveTextContent("CRM(3)");
    expect(title).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(title);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("an entry is a button; the open one is aria-current, compact rows say so", () => {
    render(
      <ResultsBlock data-testid="block">
        <ResultRow current compact tooltip="Quote for 40 kg pepper">
          <ResultTitle>Kovalam Spice quote</ResultTitle>
        </ResultRow>
        <ResultRow>
          <ResultTitle>Payment of ₹1,42,380</ResultTitle>
        </ResultRow>
      </ResultsBlock>,
    );
    expect(screen.getByTestId("block")).toHaveClass("xs-results");
    const open = screen.getByRole("button", { name: /Kovalam Spice quote/ });
    expect(open).toHaveAttribute("aria-current", "true");
    expect(open).toHaveAttribute("data-compact", "");
    expect(open).toHaveAttribute("title", "Quote for 40 kg pepper");
    expect(screen.getByRole("button", { name: /Payment/ })).not.toHaveAttribute("aria-current");
  });

  it("the bar is the library strip", () => {
    render(<ResultsBar data-testid="bar" />);
    expect(screen.getByTestId("bar")).toHaveClass("xs-results-bar");
  });

  it("score bars: an image named by its label, as many filled as the score is worth, clamped", () => {
    const { rerender } = render(<ScoreBars score={0.6} label="3 of 5" />);
    const img = screen.getByRole("img", { name: "3 of 5" });
    expect(img.querySelectorAll("i")).toHaveLength(5);
    expect(img.querySelectorAll("i[data-on]")).toHaveLength(3);
    rerender(<ScoreBars score={7} label="5 of 5" />);
    expect(screen.getByRole("img").querySelectorAll("i[data-on]")).toHaveLength(5);
  });
});
