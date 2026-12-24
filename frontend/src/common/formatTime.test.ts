import { dayName } from './formatTime';

describe('dayName', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('names days by the local calendar, not by the hours gone by', () => {
    vi.useFakeTimers({ now: new Date(2026, 2, 1, 0, 30) });
    const name = (...date: [number, number, number, number]) =>
      dayName(new Date(...date).toISOString());

    expect(name(2026, 2, 1, 0)).toBe('Today');
    expect(name(2026, 1, 28, 23)).toBe('Yesterday');
    expect(name(2026, 1, 28, 0)).toBe('Yesterday');
    expect(name(2026, 1, 27, 23)).toMatch(/27/);
    expect(name(2026, 1, 27, 23)).not.toMatch(/2026/);
    expect(name(2025, 11, 31, 12)).toMatch(/2025/);
  });
});
