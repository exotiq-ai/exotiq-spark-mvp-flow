// Words for the Fleet → Inspections tab.
//
// The tab starts inspections with a direction of 'check_in' or 'check_out'. In this flow 'check_in' is
// the inspection BEFORE the renter takes the car (saved with inspection_type 'pre_rental') and
// 'check_out' is the one when the car comes BACK ('post_rental'). The booking check-in / check-out
// dialog uses the same two words the other way round, so the tab names each inspection by the job and
// labels saved inspections from inspection_type, which means the same thing in both flows.

export type InspectionStartDirection = 'check_in' | 'check_out';

export const INSPECTION_COPY: Record<InspectionStartDirection, { title: string; description: string; start: string }> = {
  check_in: {
    title: 'Handover inspection',
    description: "Before a rental: record the car's condition before the renter takes it.",
    start: 'Start handover inspection',
  },
  check_out: {
    title: 'Return inspection',
    description: "After a rental: record the car's condition when it comes back.",
    start: 'Start return inspection',
  },
};

/** Badge text for a saved inspection, from its inspection_type. */
export function inspectionKindLabel(inspectionType: string | null | undefined): string {
  if (inspectionType === 'pre_rental') return 'Handover';
  if (inspectionType === 'post_rental') return 'Return';
  return 'Inspection';
}
