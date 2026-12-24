import { useState } from 'react';
import { formErrorsFrom, noErrors, type FormErrors } from './formErrors';

interface FormOptions<Values, Saved> {
  /** Read on the first render only. */
  initialValues: Values;
  save: (values: Values) => Promise<Saved>;
  onSaved: (saved: Saved) => void;
  onClose: () => void;
}

/** The state of a form that closes once it is saved and shows why if not. */
export function useForm<Values extends object, Saved>({
  initialValues,
  save,
  onSaved,
  onClose,
}: FormOptions<Values, Saved>) {
  const [values, setValues] = useState<Values>(initialValues);
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [busy, setBusy] = useState(false);

  /** The props that connect an input to the value called `name`. */
  const field = <Name extends keyof Values & string>(name: Name) => ({
    value: values[name],
    onChange: (value: Values[Name]) => {
      setValues((current) => ({ ...current, [name]: value }));
    },
    error: errors.fields[name],
  });

  const submit = async () => {
    setBusy(true);
    try {
      onSaved(await save(values));
      onClose();
    } catch (failure) {
      setErrors(formErrorsFrom(failure, Object.keys(values)));
      setBusy(false);
    }
  };

  return { values, field, message: errors.message, busy, submit };
}
