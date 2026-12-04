"use client";

import { useTranslations } from "next-intl";
import { Pause, Play, Stop, Volume2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReadAloudState } from "@/hooks/use-read-aloud";

interface ReadAloudBarProps {
  state: ReadAloudState;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  className?: string;
}

/** Pause, resume and stop while a message is read aloud. */
export function ReadAloudBar({ state, onPause, onResume, onStop, className }: ReadAloudBarProps) {
  const t = useTranslations('email_viewer');
  if (state === 'idle') return null;
  return (
    <div
      role="toolbar"
      aria-label={t('read_aloud')}
      data-edge="bottom"
      className={cn("xs-reader-band flex flex-wrap items-center gap-2 px-4 py-2", className)}
      data-testid="read-aloud-bar"
    >
      <Volume2 className="xs-ic" data-tone="muted" data-size="sm" aria-hidden="true" />
      <span className="me-auto" role="status">
        {state === 'paused' ? t('read_aloud_paused') : t('read_aloud_reading')}
      </span>
      {state === 'paused' ? (
        <Button variant="outline" size="xs" onClick={onResume}>
          <Play className="xs-ic" data-size="sm" aria-hidden="true" />
          {t('read_aloud_resume')}
        </Button>
      ) : (
        <Button variant="outline" size="xs" onClick={onPause}>
          <Pause className="xs-ic" data-size="sm" aria-hidden="true" />
          {t('read_aloud_pause')}
        </Button>
      )}
      <Button variant="outline" size="xs" onClick={onStop}>
        <Stop className="xs-ic" data-size="sm" aria-hidden="true" />
        {t('read_aloud_stop')}
      </Button>
    </div>
  );
}
