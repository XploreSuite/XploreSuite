"use client";

import { useState, useId } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Repeat, Trash2 } from "@/components/icons";
import { Dialog } from "@/components/ui/dialog";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { Text } from "@/components/ui/text";

export type RecurrenceEditScope = "this" | "this_and_future" | "all";

interface RecurrenceScopeDialogProps {
  isOpen: boolean;
  actionType: "edit" | "delete" | "rsvp";
  onSelect: (scope: RecurrenceEditScope) => void;
  onClose: () => void;
  /** A line under the question, e.g. that the participants get a cancellation. */
  note?: string;
  /** The series' title: a delete says which of its events go (R3). */
  eventTitle?: string;
}

const DELETE_MESSAGES: Record<RecurrenceEditScope, string> = {
  this: "delete_this_message",
  this_and_future: "delete_following_message",
  all: "delete_all_message",
};

export function RecurrenceScopeDialog({
  isOpen,
  actionType,
  onSelect,
  onClose,
  note,
  eventTitle = "",
}: RecurrenceScopeDialogProps) {
  const t = useTranslations("calendar.recurrence_scope");
  const id = useId();
  const [selected, setSelected] = useState<RecurrenceEditScope>("this");

  if (!isOpen) return null;

  const isDelete = actionType === "delete";
  const isRsvp = actionType === "rsvp";

  // An attendee cannot split the organizer's series, so an answer covers
  // one occurrence or all of them.
  const options: { value: RecurrenceEditScope; label: string }[] = [
    { value: "this", label: t("this_event") },
    ...(isRsvp ? [] : [{ value: "this_and_future" as const, label: t("this_and_future") }]),
    { value: "all", label: t("all_events") },
  ];
  // The choice outlives the dialog closing; fall back when it is not offered.
  const choice = options.some((option) => option.value === selected) ? selected : "this";

  const title = isDelete ? t("delete_question") : isRsvp ? t("rsvp_title") : t("edit_title");

  return (
    <Dialog
      isOpen
      onClose={onClose}
      size="sm"
      showClose={false}
      preventOutsideClose
      icon={
        <span className="xs-dialog-mark" data-tone={isDelete ? "danger" : undefined} aria-hidden="true">
          {isDelete ? <Trash2 /> : <Repeat />}
        </span>
      }
      title={title}
      // A delete says what goes with the chosen scope, and that it is for good.
      description={
        <span aria-live="polite">
          {isDelete
            ? t(DELETE_MESSAGES[choice], { title: eventTitle })
            : isRsvp ? t("rsvp_description") : t("description")}
        </span>
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            variant={isDelete ? "destructive" : "default"}
            onClick={() => onSelect(choice)}
          >
            {isDelete ? t("delete") : isRsvp ? t("respond") : t("save")}
          </Button>
        </>
      }
    >
      {note && <Text as="p" size="sm" tone="muted" className="mb-3">{note}</Text>}
      <RadioGroup
        label={title}
        hideLabel
        variant="card"
        name={`${id}-scope`}
        value={choice}
        onValueChange={(value) => setSelected(value as RecurrenceEditScope)}
      >
        {options.map((option) => (
          <Radio key={option.value} value={option.value} label={option.label} />
        ))}
      </RadioGroup>
    </Dialog>
  );
}
