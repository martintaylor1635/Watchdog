import { act, renderHook } from '@testing-library/react';
import { testEvent } from './eventFixture';
import { useHeldBackEvents } from './useHeldBackEvents';

function scrollPageTo(y: number) {
  vi.stubGlobal('scrollY', y);
  act(() => {
    window.dispatchEvent(new window.Event('scroll'));
  });
}

function renderWith(...ids: string[]) {
  const { result, rerender } = renderHook(
    ({ events }) => useHeldBackEvents(events),
    { initialProps: { events: ids.map((id) => testEvent(id)) } },
  );
  return {
    list: (...next: string[]) => {
      rerender({ events: next.map((id) => testEvent(id)) });
    },
    shown: () => result.current.shown.map((event) => event.id),
    heldBack: () => result.current.heldBack,
  };
}

describe('useHeldBackEvents', () => {
  it('adds new events at the top of the page only', () => {
    const page = renderWith('1');
    page.list('2', '1');
    expect(page.shown()).toEqual(['2', '1']);

    scrollPageTo(400);
    page.list('4', '3', '2', '1');
    scrollPageTo(500);
    page.list('4', '3', '2', '1', '0');
    expect(page.shown()).toEqual(['2', '1', '0']);
    expect(page.heldBack()).toBe(2);

    scrollPageTo(0);
    expect(page.shown()).toEqual(['4', '3', '2', '1', '0']);
    expect(page.heldBack()).toBe(0);
  });

  it('shows all of another list, such as after a filter change', () => {
    const page = renderWith('2', '1');
    scrollPageTo(400);

    page.list('b', 'a');
    expect(page.shown()).toEqual(['b', 'a']);
    scrollPageTo(300);
    page.list('c', 'b', 'a');
    expect(page.shown()).toEqual(['b', 'a']);
  });
});
