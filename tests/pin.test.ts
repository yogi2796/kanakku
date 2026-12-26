import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function loadPin() {
  vi.resetModules();
  const store = await import('expo-secure-store');
  (store as unknown as { __clear: () => void }).__clear();
  return import('../src/pin');
}

describe('PIN and wrong-attempt lockout', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 1, 10, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('checks the PIN and can be removed', async () => {
    const pin = await loadPin();
    expect(pin.hasPin()).toBe(false);
    pin.setPin('1234');
    expect(pin.hasPin()).toBe(true);
    expect(pin.checkPin('1234')).toBe(true);
    expect(pin.checkPin('1235')).toBe(false);
    await pin.removePin();
    expect(pin.hasPin()).toBe(false);
  });

  it('allows 5 wrong tries, then makes you wait 30 s, 60 s, 120 s', async () => {
    const pin = await loadPin();
    pin.setPin('1234');
    for (let i = 0; i < 4; i++) expect(pin.recordFailure()).toBe(0);
    expect(pin.triesLeft()).toBe(1);
    expect(pin.recordFailure()).toBe(30_000);
    expect(pin.lockoutRemainingMs()).toBe(30_000);

    vi.setSystemTime(new Date(2027, 0, 1, 10, 0, 31)); // the wait is over
    expect(pin.lockoutRemainingMs()).toBe(0);
    expect(pin.recordFailure()).toBe(60_000);

    vi.setSystemTime(new Date(2027, 0, 1, 10, 2, 0));
    expect(pin.recordFailure()).toBe(120_000);
  });

  it('caps the wait at one hour', async () => {
    const pin = await loadPin();
    let wait = 0;
    for (let i = 0; i < 20; i++) wait = pin.recordFailure();
    expect(wait).toBe(3_600_000);
  });

  it('a correct unlock or a new PIN clears the count', async () => {
    const pin = await loadPin();
    pin.setPin('1234');
    for (let i = 0; i < 5; i++) pin.recordFailure();
    expect(pin.lockoutRemainingMs()).toBeGreaterThan(0);
    pin.clearFailures();
    expect(pin.lockoutRemainingMs()).toBe(0);
    expect(pin.triesLeft()).toBe(5);
  });

  it('fingerprint setting goes away when the PIN is removed', async () => {
    const pin = await loadPin();
    pin.setPin('1234');
    pin.setBiometric(true);
    expect(pin.biometricEnabled()).toBe(true);
    await pin.removePin();
    expect(pin.biometricEnabled()).toBe(false);
  });
});
