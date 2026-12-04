import { isTimeGridSlotId } from '@/hooks/use-time-grid-focus';

/**
 * The empty hour slots of the week/day time grid, in document order. Selected
 * by their slot id, not by a bare `[data-slot]`: the UI library's parts
 * (Button, Input, ...) carry `data-slot` with their part name too.
 */
export const timeGridSlots = (root: ParentNode = document): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>('[data-slot]')).filter((el) => isTimeGridSlotId(el.dataset.slot));
