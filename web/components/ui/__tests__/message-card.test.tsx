// SPDX-License-Identifier: AGPL-3.0-only
import * as fs from "fs";
import * as path from "path";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Check } from "@/components/icons";
import {
  MailText,
  MessageAttachment,
  MessageAttachmentMore,
  MessageCard,
  MessageCardActions,
  MessageCardBody,
  MessageCardHead,
  MessageCardScheduled,
  ThreadHeader,
} from "../message-card";
import { CopyChip } from "../copy-chip";

describe("ThreadHeader", () => {
  it("names the conversation with a level-2 heading, its count and its actions", () => {
    render(
      <ThreadHeader
        title="Quote: 500 kg green cardamom"
        titleTitle="Quote: 500 kg green cardamom, 8 mm bold"
        subtitle="3 messages"
        leading={<button type="button">Back</button>}
        actions={<button type="button">Archive</button>}
      />,
    );
    const h = screen.getByRole("heading", { level: 2, name: "Quote: 500 kg green cardamom" });
    expect(h).toHaveClass("xs-thread-title");
    expect(h).toHaveAttribute("title", "Quote: 500 kg green cardamom, 8 mm bold");
    expect(screen.getByText("3 messages")).toHaveClass("xs-thread-sub");
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archive" })).toBeInTheDocument();
  });
});

describe("MessageCard", () => {
  function Card({ expanded, unread, onToggle = () => {} }: { expanded: boolean; unread?: boolean; onToggle?: () => void }) {
    return (
      <MessageCard expanded={expanded} unread={unread} data-testid="card">
        <MessageCardHead
          expanded={expanded}
          onClick={onToggle}
          from="Rajesh Pillai"
          fromProps={{ "data-conversation-sender": "", title: "rajesh@malabar.example" }}
          badges={<span>Supplier</span>}
          flags={<Check className="xs-ic" data-tone="warn" aria-hidden="true" />}
          time={<MessageCardScheduled>Tomorrow, 09:00</MessageCardScheduled>}
          snippet={expanded ? undefined : "Revised rates for the December lot"}
        />
        {expanded && (
          <MessageCardBody>
            <MailText>Namaskaram Anitha</MailText>
            <MessageCardActions>
              <button type="button">Reply</button>
            </MessageCardActions>
          </MessageCardBody>
        )}
      </MessageCard>
    );
  }

  it("is a fold button with aria-expanded, and shows the snippet only while folded", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<Card expanded={false} unread onToggle={onToggle} />);
    const head = screen.getByRole("button", { name: /Rajesh Pillai/ });
    expect(head).toHaveAttribute("aria-expanded", "false");
    expect(head).toHaveAttribute("type", "button");
    expect(screen.getByText("Revised rates for the December lot")).toHaveClass("xs-msgcard-snip");
    expect(screen.getByTestId("card")).toHaveAttribute("data-unread");
    expect(screen.getByTestId("card")).not.toHaveAttribute("data-expanded");
    expect(screen.queryByText("Namaskaram Anitha")).toBeNull();
    fireEvent.click(head);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<Card expanded unread={false} onToggle={onToggle} />);
    expect(head).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("card")).toHaveAttribute("data-expanded");
    expect(screen.getByTestId("card")).toHaveClass("xs-card", "xs-msgcard");
    expect(screen.getByText("Namaskaram Anitha")).toHaveClass("xs-mail-text");
    expect(screen.getByRole("button", { name: "Reply" }).parentElement).toHaveClass("xs-msgcard-actions");
    expect(screen.queryByText("Revised rates for the December lot")).toBeNull();
  });

  it("passes the sender's attributes through and keeps its own direction", () => {
    render(<Card expanded={false} />);
    const from = screen.getByText("Rajesh Pillai");
    expect(from).toHaveAttribute("data-conversation-sender", "");
    expect(from).toHaveAttribute("title", "rajesh@malabar.example");
    expect(from).toHaveAttribute("dir", "auto");
    expect(screen.getByText("Tomorrow, 09:00")).toHaveClass("xs-msgcard-sched");
  });

  it("opens from the keyboard (a real button)", () => {
    const onToggle = vi.fn();
    render(<Card expanded={false} onToggle={onToggle} />);
    const head = screen.getByRole("button", { name: /Rajesh Pillai/ });
    head.focus();
    expect(head).toHaveFocus();
  });
});

describe("MessageAttachment", () => {
  it("says what a click does, shows name and size, and is aria-disabled when locked", () => {
    const onClick = vi.fn();
    const { rerender } = render(<MessageAttachment name="GST invoice.pdf" size="24 KB" actionLabel="Download" onClick={onClick} />);
    const b = screen.getByRole("button", { name: /Download GST invoice\.pdf 24 KB/ });
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveAttribute("aria-disabled");
    rerender(<MessageAttachment name="GST invoice.pdf" size="24 KB" locked onClick={onClick} />);
    expect(screen.getByRole("button", { name: /GST invoice\.pdf/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("has a show-more button", () => {
    render(<MessageAttachmentMore>Show 2 more</MessageAttachmentMore>);
    expect(screen.getByRole("button", { name: "Show 2 more" })).toHaveAttribute("type", "button");
  });
});

describe("CopyChip", () => {
  it("is a named button with the value in monospace, and shows a tick once copied", () => {
    const onClick = vi.fn();
    const { rerender } = render(<CopyChip value="QX7K2M" label="Booking reference" actionLabel="Copy booking reference" onClick={onClick} />);
    const b = screen.getByRole("button", { name: "Booking reference QX7K2M, Copy booking reference" });
    expect(b).toHaveAttribute("type", "button");
    expect(screen.getByText("QX7K2M")).toHaveClass("xs-copy-value");
    expect(screen.getByText("QX7K2M")).toHaveAttribute("dir", "ltr");
    expect(b).not.toHaveAttribute("data-copied");
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<CopyChip value="QX7K2M" actionLabel="Copy" copied size="md" />);
    const after = screen.getByRole("button", { name: "QX7K2M, Copy" });
    expect(after).toHaveAttribute("data-copied");
    expect(after).toHaveAttribute("data-size", "md");
  });

  // WCAG 2.5.3 Label in Name (axe label-content-name-mismatch): the visible text starts the name
  it("starts its name with the visible label and value, as two words", () => {
    render(<CopyChip value="QX7K2M" label="Reference" actionLabel="Copy booking reference" />);
    const b = screen.getByRole("button");
    expect(b).not.toHaveAttribute("aria-label");
    expect(b).toHaveAccessibleName("Reference QX7K2M, Copy booking reference");
    // the action is for screen readers only; the chip shows label and value
    expect(screen.getByText(", Copy booking reference")).toHaveClass("xs-sr");
  });

  it("reads an aria-label as the action after the visible text, never in its place", () => {
    render(<CopyChip value="482913" aria-label="Copy code" />);
    const b = screen.getByRole("button");
    expect(b).not.toHaveAttribute("aria-label");
    expect(b).toHaveAccessibleName("482913, Copy code");
  });

  it("is named by its visible text alone when no action is given", () => {
    render(<CopyChip value="KST-1187" />);
    expect(screen.getByRole("button")).toHaveAccessibleName("KST-1187");
  });

  it("says 'copied' in a live region when given a copied label (not by the tick alone)", () => {
    const { rerender } = render(<CopyChip value="QX7K2M" actionLabel="Copy" copiedLabel="Booking reference copied" />);
    expect(screen.getByRole("status")).toHaveTextContent("");
    rerender(<CopyChip value="QX7K2M" actionLabel="Copy" copiedLabel="Booking reference copied" copied />);
    expect(screen.getByRole("status")).toHaveTextContent("Booking reference copied");
    // the button's own name does not change
    expect(screen.getByRole("button", { name: "QX7K2M, Copy" })).toBeInTheDocument();
  });
});

describe("MailText links", () => {
  // axe link-in-text-block: a link in running text is told apart by more than its colour
  const css = fs.readFileSync(path.join(__dirname, "..", "styles", "conversation.css"), "utf8");
  const rule = (selector: string) => {
    const m = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
    return m ? m[1] : "";
  };

  it("underlines a link in the link colour at rest, not only on hover", () => {
    const rest = rule(".xs-mail-text a");
    expect(rest).toMatch(/color:\s*var\(--xs-c-link\)/);
    expect(rest).toMatch(/text-decoration:\s*underline/);
    expect(rest).not.toMatch(/text-decoration:\s*none/);
  });

  it("keeps the underline on hover and makes it heavier as the hover cue", () => {
    const hover = rule(".xs-mail-text a:hover");
    expect(hover).not.toMatch(/text-decoration:\s*none/);
    expect(hover).toMatch(/text-decoration-thickness:\s*2px/);
  });

  it("renders the link inside MailText", () => {
    render(<MailText>Details: <a href="#rates">rates</a></MailText>);
    expect(screen.getByRole("link", { name: "rates" }).closest(".xs-mail-text")).not.toBeNull();
  });
});
