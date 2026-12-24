import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EnabledSwitch } from './EnabledSwitch';
import { NotifierProvider } from './Notifier';

describe('EnabledSwitch', () => {
  it('goes back and says why when the change could not be saved', async () => {
    render(
      <NotifierProvider>
        <EnabledSwitch
          name="Gate"
          enabled
          save={() => Promise.reject(new Error('The disk is full.'))}
          onSettled={vi.fn()}
        />
      </NotifierProvider>,
    );
    const input = screen.getByRole('switch', { name: 'Gate enabled' });
    await userEvent.click(input);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not switch “Gate” off: The disk is full.',
    );
    await waitFor(() => {
      expect(input).toBeChecked();
    });
  });
});
