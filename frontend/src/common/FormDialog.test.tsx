import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormDialog } from './FormDialog';

function renderForm(changed: boolean) {
  const onClose = vi.fn();
  render(
    <FormDialog
      title="Edit Gate"
      error={null}
      busy={false}
      changed={changed}
      onSubmit={vi.fn()}
      onClose={onClose}
    >
      {null}
    </FormDialog>,
  );
  return onClose;
}

describe('FormDialog', () => {
  it('closes at once when nothing was changed', async () => {
    const onClose = renderForm(false);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    ['Escape', () => userEvent.keyboard('{Escape}')],
    [
      'Cancel',
      () => userEvent.click(screen.getByRole('button', { name: 'Cancel' })),
    ],
  ])('asks before %s discards changes', async (_, close) => {
    const onClose = renderForm(true);
    await close();
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
  });
});
