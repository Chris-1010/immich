import { formatActivityDate, formatActivityTime, humaniseJobName, ordinal } from '$lib/utils/queue-activity';

describe('ordinal', () => {
  it.each([
    [1, '1st'],
    [2, '2nd'],
    [3, '3rd'],
    [4, '4th'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [21, '21st'],
    [22, '22nd'],
    [23, '23rd'],
    [31, '31st'],
  ])('formats %i as %s', (day, expected) => {
    expect(ordinal(day)).toBe(expected);
  });
});

describe('formatActivityTime', () => {
  it('formats a local date and time', () => {
    expect(formatActivityTime(new Date(2026, 10, 23, 16, 42))).toBe('Mon 23rd Nov 26 16:42');
  });

  it('pads the hour, minute and year', () => {
    expect(formatActivityTime(new Date(2005, 0, 1, 7, 5))).toBe('Sat 1st Jan 05 07:05');
  });

  it('accepts an ISO string', () => {
    const date = new Date(2026, 1, 12, 0, 0);
    expect(formatActivityTime(date.toISOString())).toBe('Thu 12th Feb 26 00:00');
  });
});

describe('humaniseJobName', () => {
  it('splits a job name into words', () => {
    expect(humaniseJobName('AssetGenerateThumbnails')).toBe('Asset generate thumbnails');
  });
});

describe('formatActivityDate', () => {
  it('drops the time', () => {
    expect(formatActivityDate(new Date(2026, 10, 23, 16, 42))).toBe('Mon 23rd Nov 26');
  });
});
