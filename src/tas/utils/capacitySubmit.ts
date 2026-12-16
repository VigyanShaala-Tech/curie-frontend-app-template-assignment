/** Keep saved and edited answers intact when any answer exceeds field capacity. */

export function capacitySubmitPlan(
  answers: Record<string, string> | undefined,
  clampedData: Record<string, string>,
  capacityFull: Record<string, boolean>,
): {
    abort: boolean;
    nextFormData?: Record<string, string>;
  } {
  if (Object.keys(capacityFull).length > 0) {
    return { abort: true };
  }
  if (answers) {
    return { abort: false, nextFormData: clampedData };
  }
  return { abort: false };
}
