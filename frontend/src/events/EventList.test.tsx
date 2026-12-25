import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { testEvent } from './eventFixture';
import { EventList } from './EventList';

vi.mock('./SnapshotView', () => ({ SnapshotView: () => null }));

const events = [
  testEvent('2', { cameraId: 'gate', label: 'car' }),
  testEvent('1', { cameraId: 'yard', label: 'person' }),
];

describe('EventList', () => {
  it('moves between events and closes with one step back', async () => {
    render(
      <MemoryRouter>
        <EventList events={events} showCamera />
      </MemoryRouter>,
    );
    const [newest] = screen.getAllByRole('button');
    if (!newest) throw new Error('The list is empty.');
    fireEvent.click(newest);
    expect(screen.getByRole('dialog', { name: 'Car at gate' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Newer' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    expect(
      screen.getByRole('dialog', { name: 'Person at yard' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Older' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('keeps an open event that the list drops, but only its ID in the history', () => {
    let state: unknown;
    function History() {
      state = useLocation().state;
      return null;
    }
    const list = (shown: typeof events) => (
      <MemoryRouter>
        <EventList events={shown} showCamera />
        <History />
      </MemoryRouter>
    );
    const { rerender } = render(list(events));
    const oldest = screen.getAllByRole('button').at(-1);
    if (!oldest) throw new Error('The list is empty.');
    fireEvent.click(oldest);
    rerender(list(events.slice(0, 1)));

    expect(
      screen.getByRole('dialog', { name: 'Person at yard' }),
    ).toBeVisible();
    expect(state).toEqual({ openedEventId: '1' });
  });

  it('does not open an event by itself when the list gets it later', () => {
    const entry = { pathname: '/', state: { openedEventId: '9' } };
    const list = (shown: typeof events) => (
      <MemoryRouter initialEntries={[entry]}>
        <EventList events={shown} showCamera />
      </MemoryRouter>
    );
    const { rerender } = render(list(events));
    rerender(list([...events, testEvent('9')]));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows an event again that the list no longer has', () => {
    const [newest, older] = events;
    if (!newest || !older) throw new Error('There are no events.');
    const page = (state: unknown, shown: typeof events) => (
      <MemoryRouter initialEntries={[{ pathname: '/', state }]}>
        <EventList events={shown} showCamera />
      </MemoryRouter>
    );
    const { unmount } = render(page(null, events));
    fireEvent.click(screen.getAllByRole('button')[1] ?? document.body);
    unmount();
    render(page({ openedEventId: older.id }, [newest]));

    expect(
      screen.getByRole('dialog', { name: 'Person at yard' }),
    ).toBeVisible();
  });
});
