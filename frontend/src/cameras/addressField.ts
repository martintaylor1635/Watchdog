export interface AddressFieldProps {
  /** The camera's address, which every kind of connection boils down to. */
  value: string;
  onChange: (url: string) => void;
  error?: string | undefined;
}

/** Keeps phones from correcting what looks like a misspelled word. */
export const addressInputProps = {
  spellCheck: false,
  autoCapitalize: 'off',
  autoCorrect: 'off',
  inputMode: 'url',
} as const;
