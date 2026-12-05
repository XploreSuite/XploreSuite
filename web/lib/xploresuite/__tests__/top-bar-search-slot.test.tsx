import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getTopBarSearchSlot, setTopBarSearchSlot, subscribeTopBarSearchSlot, useTopBarSearchSlot } from "../top-bar-search-slot";

afterEach(() => setTopBarSearchSlot(null));

function Probe({ seen }: { seen: (el: HTMLElement | null) => void }) {
  seen(useTopBarSearchSlot());
  return null;
}

describe("the top bar's search slot", () => {
  it("is null until the bar registers one, then follows it", () => {
    const seen = vi.fn();
    render(<Probe seen={seen} />);
    expect(seen).toHaveBeenLastCalledWith(null);
    const el = document.createElement("div");
    act(() => setTopBarSearchSlot(el));
    expect(seen).toHaveBeenLastCalledWith(el);
    expect(getTopBarSearchSlot()).toBe(el);
    act(() => setTopBarSearchSlot(null));
    expect(seen).toHaveBeenLastCalledWith(null);
  });

  it("tells subscribers once per change, and not after they leave", () => {
    const l = vi.fn();
    const off = subscribeTopBarSearchSlot(l);
    const el = document.createElement("div");
    setTopBarSearchSlot(el);
    setTopBarSearchSlot(el);
    expect(l).toHaveBeenCalledTimes(1);
    off();
    setTopBarSearchSlot(null);
    expect(l).toHaveBeenCalledTimes(1);
  });
});
