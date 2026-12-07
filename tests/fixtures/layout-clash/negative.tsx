// SPDX-License-Identifier: AGPL-3.0-only
// layout-clash negative cases: none of these elements may be reported.
import { DividedList } from "@/components/ui/divided-list";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

export function Negative({ isMobile }: { isMobile: boolean }) {
  return (
    <div>
      {/* layout utilities on a plain wrapper around the library element (the fix pattern) */}
      <div className={isMobile ? "px-4" : "px-6"}>
        <DividedList as="div" bare>
          <div className="py-4">One</div>
          <div className="py-4">Two</div>
        </DividedList>
      </div>
      {/* colour-only border utilities set no layout */}
      <DividedList className="border-border border-primary/40">
        <li>Three</li>
      </DividedList>
      {/* a library class with no layout CSS of its own */}
      <Text size="sm" className="mt-2 px-1 w-full">Four</Text>
      {/* important utilities win over unlayered CSS */}
      <Button className="!px-2 gap-1!">Five</Button>
      {/* a utility that only restates the library value (.xs-divided margin: 0) */}
      <DividedList className="m-0">
        <li>Six</li>
      </DividedList>
      {/* space-y styles the children, not the element */}
      <DividedList className="space-y-2">
        <li>Seven</li>
      </DividedList>
    </div>
  );
}
