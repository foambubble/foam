import dayjs from 'dayjs';
import { convertDateformatToDayjs } from './date-format';

// Expected values are what dateformat 4.5.1, which read these settings
// before Day.js, gives for the same date and format
const date = new Date(2026, 0, 4, 9, 7, 5);
const format = (dateformat: string) =>
  dayjs(date).format(convertDateformatToDayjs(dateformat));

describe('convertDateformatToDayjs', () => {
  it('keeps the date tokens', () => {
    expect(format('yyyy-mm-dd')).toEqual('2026-01-04');
    expect(format('dddd, mmmm d, yyyy')).toEqual('Sunday, January 4, 2026');
  });

  it('reads MM as minutes, not months', () => {
    expect(format('yyyy-mm-dd HH:MM')).toEqual('2026-01-04 09:07');
    expect(format('yyyy-mm-dd-HH-MM-ss')).toEqual('2026-01-04-09-07-05');
    expect(format('H:M:s')).toEqual('9:7:5');
  });

  it('reads TT and tt as AM/PM', () => {
    expect(format('h:MM TT')).toEqual('9:07 AM');
    expect(format('hh:MM tt')).toEqual('09:07 am');
  });

  it('keeps quoted text as it is', () => {
    expect(format("'Journal' yyyy-mm-dd")).toEqual('Journal 2026-01-04');
    expect(format('"Journal" yyyy-mm-dd')).toEqual('Journal 2026-01-04');
    expect(format("yyyy-mm-dd 'daily'")).toEqual('2026-01-04 daily');
    expect(format("yyyy-mm-dd''")).toEqual('2026-01-04');
  });
});
