"use client";

import { useTranslations } from "next-intl";
import { Button, type ButtonSize } from "@/components/ui/button";
import { Check } from "@/components/icons";
import { Text, type TextTone } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { CalendarParticipant } from "@/lib/jmap/types";

type Status = CalendarParticipant["participationStatus"];

/**
 * A participation status as a text tone (the theme's readable status shades, styles/base.css
 * .xs-text[data-tone]): the status fills are too light for text on a light ground.
 */
export const STATUS_TONE: Record<string, TextTone> = {
  accepted: "ok",
  declined: "bad",
  tentative: "warn",
  "needs-action": "muted",
};


/** Translation keys of the participation statuses. */
export const STATUS_LABEL: Record<string, string> = {
  accepted: "participants.accepted",
  declined: "participants.declined",
  tentative: "participants.tentative",
  "needs-action": "participants.needs_action",
};

/**
 * The statuses in plain words for the participant lists (pim-19): the
 * standard's "Needs action" reads "Not answered yet". Keys of ux_pim_event.
 */
export const PARTICIPANT_STATUS_WORDS: Record<string, string> = {
  accepted: "status_accepted",
  declined: "status_declined",
  tentative: "status_tentative",
  "needs-action": "status_needs_action",
  delegated: "status_delegated",
};

/** A participant's answer, as a short coloured word. */
export function ParticipantStatusBadge({ status, className }: { status: Status; className?: string }) {
  const t = useTranslations("ux_pim_event");
  return (
    <Text size="xs" tone={STATUS_TONE[status] ?? "muted"} className={cn("flex-shrink-0", className)}>
      {t(PARTICIPANT_STATUS_WORDS[status] ?? PARTICIPANT_STATUS_WORDS["needs-action"])}
    </Text>
  );
}

// Neutral secondary buttons; the chosen answer is filled in its status colour (Button tone
// ok / warn / bad with aria-pressed, styles/actions.css: the theme's status pair, AA in every theme).
const ANSWERS: { status: Status; label: string; tone: "ok" | "warn" | "bad" }[] = [
  { status: "accepted", label: "participants.accept", tone: "ok" },
  { status: "tentative", label: "participants.maybe", tone: "warn" },
  { status: "declined", label: "participants.decline", tone: "bad" },
];

/** The three answers to an invitation, the current one filled. */
export function RsvpButtons({
  status,
  onRespond,
  size = "sm",
}: {
  status: Status | null;
  onRespond: (status: Status) => void;
  size?: ButtonSize;
}) {
  const t = useTranslations("calendar");
  return (
    <div className="flex flex-wrap gap-2">
      {ANSWERS.map((answer) => {
        const chosen = status === answer.status;
        return (
          <Button
            key={answer.status}
            size={size}
            variant="secondary"
            tone={answer.tone}
            aria-pressed={chosen}
            onClick={() => onRespond(answer.status)}
            leadingIcon={chosen ? <Check className="xs-ic" /> : undefined}
          >
            {t(answer.label)}
          </Button>
        );
      })}
    </div>
  );
}
