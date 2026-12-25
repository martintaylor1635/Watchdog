import { ApiError } from '../api/client';
import { formErrorsFrom } from './formErrors';

describe('formErrorsFrom', () => {
  it('shows above the form what belongs to none of its fields', () => {
    const error = new ApiError('Some fields are not valid.', 422, {
      name: 'This field is required.',
      body: 'Give either an email or a user_id.',
    });
    expect(formErrorsFrom(error, ['name', 'email'])).toEqual({
      fields: { name: 'This field is required.' },
      message: 'body: Give either an email or a user_id.',
    });
  });

  it('shows the message of an error that names no fields', () => {
    const error = new ApiError('Cannot reach the Watchdog server.', 0);
    expect(formErrorsFrom(error, ['name'])).toEqual({
      fields: {},
      message: 'Cannot reach the Watchdog server.',
    });
  });
});
