// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Clock, Truck } from "@/components/icons";
import {
  SmartCard,
  SmartCardActionsSep,
  SmartCardChoice,
  SmartCardEyebrowNote,
  SmartCardHint,
  SmartCardMeta,
  SmartCardNote,
  SmartCardText,
  SmartCardValue,
  Swatch,
} from "../smart-card";

describe("SmartCard", () => {
  it("is a named region with eyebrow, a level-3 title, pills, meta rows and actions", () => {
    render(
      <SmartCard
        name="Parcel"
        icon={<Truck className="xs-ic" />}
        eyebrow={<>Parcel · <SmartCardEyebrowNote>sent by bluedart.example</SmartCardEyebrowNote></>}
        title="Kovalam Spice order 1187"
        pills={<span>In transit</span>}
        actions={<button type="button">Track</button>}
        actionsProps={{ "data-testid": "actions" }}
      >
        <SmartCardMeta icon={<Clock className="xs-ic" />}>
          Expected by <SmartCardValue>Fri, 6 Dec</SmartCardValue>
          <SmartCardHint>local time</SmartCardHint>
        </SmartCardMeta>
      </SmartCard>,
    );
    const region = screen.getByRole("region", { name: "Parcel" });
    expect(region).toHaveClass("xs-card", "xs-smart");
    expect(region).toHaveAttribute("data-tone", "info");
    expect(region).not.toHaveAttribute("data-struck");
    expect(within(region).getByRole("heading", { level: 3, name: "Kovalam Spice order 1187" })).toHaveClass("xs-smart-title");
    expect(within(region).getByText("sent by bluedart.example")).toHaveClass("xs-smart-eyebrow-note");
    expect(within(region).getByText("Fri, 6 Dec")).toHaveClass("xs-smart-value");
    expect(within(region).getByText("local time")).toHaveClass("xs-smart-hint");
    expect(within(region).getByTestId("actions")).toHaveClass("xs-smart-actions");
    // the disc is decorative
    expect(region.querySelector(".xs-smart-disc")).toHaveAttribute("aria-hidden", "true");
  });

  it("reads a title drawn from parts by its label, and strikes a cancelled card", () => {
    render(<SmartCard name="Flight" icon={<Truck />} tone="bad" struck title={<span>COK → BLR</span>} titleLabel="Kochi to Bengaluru" />);
    const region = screen.getByRole("region", { name: "Flight" });
    expect(region).toHaveAttribute("data-struck");
    expect(region).toHaveAttribute("data-tone", "bad");
    expect(screen.getByRole("heading", { name: /Kochi to Bengaluru/ })).toBeInTheDocument();
    expect(screen.getByTestId("structured-mail-title-visual")).toHaveAttribute("aria-hidden", "true");
  });

  it("can be a plain div that unfolds as a button (Enter / Space)", () => {
    const onKeyDown = vi.fn();
    render(<SmartCard as="div" icon={<Truck />} role="button" tabIndex={0} aria-expanded={false} onKeyDown={onKeyDown} eyebrow="Invitation" />);
    const card = screen.getByRole("button", { name: /Invitation/ });
    expect(card.tagName).toBe("DIV");
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(card).not.toHaveAttribute("aria-label");
  });

  it("draws notes, text, a separator and a swatch from the library", () => {
    render(
      <>
        <SmartCardNote title="Proposed changes">x</SmartCardNote>
        <SmartCardText note>Sounds good</SmartCardText>
        <SmartCardActionsSep />
        <Swatch color="#2563eb" />
        <SmartCardValue mono strong struck as="bdi">E-1234</SmartCardValue>
      </>,
    );
    expect(screen.getByText("Proposed changes")).toHaveClass("xs-smart-note-title");
    expect(screen.getByText("Sounds good")).toHaveAttribute("data-note");
    const v = screen.getByText("E-1234");
    expect(v.tagName).toBe("BDI");
    expect(v).toHaveAttribute("data-mono");
    expect(v).toHaveAttribute("data-strong");
    expect(v).toHaveAttribute("data-struck");
    const sw = document.querySelector(".xs-swatch") as HTMLElement;
    expect(sw.style.getPropertyValue("--xs-swatch")).toBe("#2563eb");
    expect(sw).toHaveAttribute("aria-hidden", "true");
  });
});

describe("SmartCardChoice", () => {
  it("is a toggle button (aria-pressed) in its tone, disabled while busy", () => {
    const onClick = vi.fn();
    const { rerender } = render(<SmartCardChoice tone="ok" pressed={false} onClick={onClick}>Accept</SmartCardChoice>);
    const b = screen.getByRole("button", { name: "Accept" });
    expect(b).toHaveAttribute("aria-pressed", "false");
    expect(b).toHaveAttribute("data-choice", "ok");
    expect(b).toHaveClass("xs-btn", "xs-smart-choice");
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<SmartCardChoice tone="ok" pressed disabled onClick={onClick}>Accept</SmartCardChoice>);
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(b).toBeDisabled();
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
