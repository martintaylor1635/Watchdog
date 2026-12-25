import { ApiError, errorMessage } from '../api/client';

export interface FormErrors {
  /** Messages shown under the field they belong to. */
  fields: Record<string, string>;
  /** Shown above the form: everything that has no field of its own. */
  message: string | null;
}

export const noErrors: FormErrors = { fields: {}, message: null };

/** Splits a failed save into messages for the form's fields and the rest. */
export function formErrorsFrom(
  error: unknown,
  formFields: readonly string[],
): FormErrors {
  if (!(error instanceof ApiError) || !Object.keys(error.fields).length) {
    return { fields: {}, message: errorMessage(error) };
  }
  const fields: Record<string, string> = {};
  const unplaced: string[] = [];
  for (const [field, text] of Object.entries(error.fields)) {
    if (formFields.includes(field)) fields[field] = text;
    else unplaced.push(`${field}: ${text}`);
  }
  return {
    fields,
    message: unplaced.length
      ? unplaced.join(' ')
      : 'Please correct the highlighted fields.',
  };
}
