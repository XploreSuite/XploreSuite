import type { MessageDoubleClick } from '@/stores/settings-store';

/**
 * Whether a double-click on a message in the list opens it in a window of
 * its own (#1814): only where that is on offer and not on a phone, by the
 * Reading setting "Double-click a message".
 */
export function doubleClickOpensWindow(opts: {
  canOpenWindow: boolean;
  isMobile: boolean;
  messageDoubleClick: MessageDoubleClick;
}): boolean {
  if (!opts.canOpenWindow || opts.isMobile) return false;
  return opts.messageDoubleClick === 'new-window';
}
