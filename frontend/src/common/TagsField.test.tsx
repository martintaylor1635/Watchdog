import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagsField } from './TagsField';

describe('TagsField', () => {
  it('does not add a value twice when a space follows it', async () => {
    const onChange = vi.fn();
    render(
      <TagsField
        label="Labels"
        value={['car']}
        onChange={onChange}
        options={[]}
        freeSolo
        helperText="Such as person or car."
      />,
    );
    // Phone keyboards end a suggested word with a space.
    await userEvent.type(screen.getByLabelText('Labels'), 'car {Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['car']);
  });
});
