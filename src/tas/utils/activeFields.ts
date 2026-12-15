import type { FormField, Template } from '../types';

/**
 * Active/editable fields for the current submission canvas:
 * template fields that have a position (present and editable on the canvas).
 */
export function getActiveFields(template: Template | null | undefined): FormField[] {
  if (!template) {
    return [];
  }
  return template.fields.filter((field) => Boolean(template.field_positions[field.id]));
}

export function isFieldEmpty(
  formData: Record<string, string>,
  fieldId: string,
): boolean {
  return !(formData[fieldId] ?? '').trim();
}

export const UNCHANGED_REATTEMPT_MESSAGE = 'Change at least one answer before resubmitting.';

export function answersUnchanged(
  answers: Record<string, string>,
  previous: Record<string, string>,
): boolean {
  const normalize = (value?: string) => (typeof value === 'string'
    ? value.replace(/\r\n?/g, '\n').trim()
    : value ?? '');
  return Object.keys({ ...previous, ...answers }).every(
    (fieldId) => normalize(answers[fieldId]) === normalize(previous[fieldId]),
  );
}
