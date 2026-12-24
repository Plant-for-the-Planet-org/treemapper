import { measuredSize } from './monitoring-plots.service';

describe('measuredSize', () => {
  it('reads 0 on a dead tree as not measured', () => {
    expect(measuredSize('dead', 0)).toBeNull();
  });

  it('keeps a real size, and a 0 entered for a living tree', () => {
    expect(measuredSize('dead', 1.8)).toBe(1.8);
    expect(measuredSize('alive', 0)).toBe(0);
    expect(measuredSize(null, 2)).toBe(2);
  });

  it('reads a missing size as not measured', () => {
    expect(measuredSize('alive', undefined)).toBeNull();
    expect(measuredSize('alive', null)).toBeNull();
  });
});
