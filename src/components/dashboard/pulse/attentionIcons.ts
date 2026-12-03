import {
  CalendarClock,
  CalendarX2,
  CarFront,
  ClipboardList,
  Clock,
  CreditCard,
  FileWarning,
  PackageX,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/**
 * Pulse → Attention required: one icon per kind of row, never shared, because in a short list the icon is
 * the row's only visual key. "Never picked up" and "Overdue tasks" were both a clipboard and two unrelated
 * rows were both a wrench (round 5, sonnet-B R5-4, opus-B R5-9).
 */
export const ATTENTION_ICONS = {
  late: Clock,
  "never-picked-up": CalendarX2,
  pickups: CarFront,
  payments: CreditCard,
  tasks: ClipboardList,
  overdue_wo: Wrench,
  blocked_wo: PackageX,
  docs: FileWarning,
  maintenance: CalendarClock,
} satisfies Record<string, LucideIcon>;

export type AttentionCategoryId = keyof typeof ATTENTION_ICONS;
