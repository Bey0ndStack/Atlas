/** Shared between server actions and client forms. */
export type FormState = {
  ok?: boolean;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  /** Echo back non-secret values so forms keep their input after an error. */
  values?: Record<string, string>;
};

export const initialFormState: FormState = {};
