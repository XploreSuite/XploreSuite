// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { createRef } from "react";
import { Code } from "../code";
import { Mark } from "../mark";
import { DividedList } from "../divided-list";
import { Text } from "../text";

describe("Text mono", () => {
  it("sets data-mono only when asked", () => {
    render(<><Text mono>482 913</Text><Text>Inbox</Text></>);
    expect(screen.getByText("482 913")).toHaveAttribute("data-mono", "");
    expect(screen.getByText("Inbox")).not.toHaveAttribute("data-mono");
  });
});

describe("Code", () => {
  it("renders an inline code by default", () => {
    render(<Code>X-Spam-Score</Code>);
    const el = screen.getByText("X-Spam-Score");
    expect(el.tagName).toBe("CODE");
    expect(el).toHaveClass("xs-code");
  });

  it("renders a pre block with block, keeps props and forwards the ref", () => {
    const ref = createRef<HTMLElement>();
    render(<Code block ref={ref} aria-label="Headers" className="mt-2">{"Received: from mx1\nDate: Fri"}</Code>);
    const el = screen.getByLabelText("Headers");
    expect(el.tagName).toBe("PRE");
    expect(el).toHaveClass("xs-codeblock", "mt-2");
    expect(ref.current).toBe(el);
  });
});

describe("Mark", () => {
  it("renders a mark with the xs-mark role", () => {
    render(<p>Rates for <Mark>cardamom</Mark></p>);
    const el = screen.getByText("cardamom");
    expect(el.tagName).toBe("MARK");
    expect(el).toHaveClass("xs-mark");
  });
});

describe("DividedList", () => {
  it("renders a ul by default and the element asked for", () => {
    const { rerender } = render(<DividedList aria-label="Files"><li>invoice.pdf</li></DividedList>);
    expect(screen.getByLabelText("Files").tagName).toBe("UL");
    expect(screen.getByLabelText("Files")).toHaveClass("xs-divided");
    rerender(<DividedList as="div" aria-label="Files"><div>invoice.pdf</div></DividedList>);
    expect(screen.getByLabelText("Files").tagName).toBe("DIV");
  });
});
