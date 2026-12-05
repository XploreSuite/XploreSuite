import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccountRecord, openAccountKey, rewrapAccountKey, StoreKeyLayerMissingError } from '@/lib/store/client/keys';
import { importLockKey, keyFromPin, lockLayer, open, PBKDF2_ITERATIONS, pinIsObvious, pinLongEnough } from '../crypto';
import { rotateVaultKey, createVault, deleteVault, FREE_FAILURES, LONGEST_WAIT_MS, openSealedDrafts, openVaultWithPin, PinBlockedError, pinBlockedUntil, readVault, sealDraft, waitAfter, WrongPinError } from '../vault';

const PIN = 'correct-pin';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

beforeEach(async () => {
  await deleteVault();
});

describe('the PIN', () => {
  it('uses PBKDF2 with at least 600,000 iterations and a random salt', async () => {
    (await createVault(PIN)).fill(0);
    const first = await readVault();
    expect(first?.pin.iterations).toBeGreaterThanOrEqual(600_000);
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(600_000);
    await deleteVault();
    (await createVault(PIN)).fill(0);
    const second = await readVault();
    expect(hex(second!.pin.salt)).not.toBe(hex(first!.pin.salt));
  });

  it('opens the lock key with the right PIN and not with a wrong one', async () => {
    const raw = await createVault(PIN);
    expect(hex(await openVaultWithPin(PIN))).toBe(hex(raw));
    await expect(openVaultWithPin('wrong-pin')).rejects.toBeInstanceOf(WrongPinError);
  });

  it('keeps nothing readable: the lock key isn\'t in what is stored', async () => {
    const raw = await createVault(PIN);
    const stored = await readVault();
    const bytes = hex(stored!.pin.data);
    expect(bytes).not.toContain(hex(raw));
    expect(JSON.stringify(stored)).not.toContain(PIN);
  });

  it.each([
    '000000', '999999', 'aaaaaa', '123456', '654321', '234567', '012345', '1234567890', 'abcdef', 'ABCDEF', 'fedcba',
    '121212', '123123', 'abcabc', '112233', 'password', 'Password1', 'qwerty', 'qwertz', '147258', '159753', '1q2w3e', 'letmein',
  ])('refuses %s as too easy to guess', (pin) => {
    expect(pinIsObvious(pin)).toBe(true);
  });

  it.each(['it-pin-4827', 'correct-pin', '482913', '135792', 'horse battery', '1234567a9'])('takes %s', (pin) => {
    expect(pinIsObvious(pin)).toBe(false);
  });

  it('must be long enough, counted in characters', () => {
    expect(pinLongEnough('1234')).toBe(false);
    expect(pinLongEnough('12345')).toBe(true);
    expect(pinLongEnough('äöüß')).toBe(false);
    expect(pinLongEnough('äöüßé')).toBe(true);
  });

  it('a minimum from a policy can raise the length, never lower it', () => {
    expect(pinLongEnough('5820374', 8)).toBe(false);
    expect(pinLongEnough('58203749', 8)).toBe(true);
    expect(pinLongEnough('4829', 3)).toBe(false);
  });

  it.each(['12345', '54321', '11111', 'abcde', '12121', 'qwert', 'asdfg', '12321'])('refuses the 5-character %s as too easy to guess', (pin) => {
    expect(pinIsObvious(pin)).toBe(true);
  });

  it.each(['48291', '73915', 'k8r2m'])('takes the 5-character %s', (pin) => {
    expect(pinIsObvious(pin)).toBe(false);
  });
});

describe('wrong PINs', () => {
  const NOW = 1_700_000_000_000;

  async function failTimes(count: number, now = NOW): Promise<void> {
    for (let i = 0; i < count; i += 1) {
      await openVaultWithPin('wrong-pin', now + i).catch((error) => {
        if ((error as Error).name !== 'WrongPinError') throw error;
      });
    }
  }

  it('cost nothing at first, then a growing wait, up to a long one and no wipe', () => {
    expect(waitAfter(FREE_FAILURES)).toBe(0);
    expect(waitAfter(FREE_FAILURES + 1)).toBe(30_000);
    expect(waitAfter(FREE_FAILURES + 2)).toBe(60_000);
    expect(waitAfter(1000)).toBe(LONGEST_WAIT_MS);
  });

  it('block the next try even with the right PIN', async () => {
    await createVault(PIN);
    await failTimes(FREE_FAILURES + 1);
    await expect(openVaultWithPin(PIN, NOW + FREE_FAILURES + 2)).rejects.toBeInstanceOf(PinBlockedError);
  });

  it('are still counted after a reload', async () => {
    await createVault(PIN);
    await failTimes(FREE_FAILURES + 1);
    vi.resetModules();
    const fresh = await import('../vault');
    await expect(fresh.openVaultWithPin(PIN, NOW + 100)).rejects.toMatchObject({ name: 'PinBlockedError' });
    expect(await fresh.pinBlockedUntil(NOW + 100)).toBeGreaterThan(NOW + 100);
  });

  it('are counted before the check, so leaving during one gains nothing', async () => {
    await createVault(PIN);
    await failTimes(FREE_FAILURES);
    // A check that never finishes: the page was closed while PBKDF2 ran.
    const derive = vi.spyOn(crypto.subtle, 'deriveKey').mockImplementationOnce(() => new Promise(() => {}));
    void openVaultWithPin('wrong-pin', NOW + 50);
    await vi.waitFor(() => expect(derive).toHaveBeenCalled());
    derive.mockRestore();
    expect(await pinBlockedUntil(NOW + 51)).toBeGreaterThan(NOW + 51);
  });

  it('are forgotten after the right PIN', async () => {
    await createVault(PIN);
    await failTimes(FREE_FAILURES);
    await openVaultWithPin(PIN, NOW + 100);
    expect(await pinBlockedUntil(NOW + 200)).toBe(0);
    await failTimes(FREE_FAILURES, NOW + 200);
    expect(await pinBlockedUntil(NOW + 300)).toBe(0);
  });

  it('count again after the wait, for longer', async () => {
    await createVault(PIN);
    await failTimes(FREE_FAILURES + 1);
    const later = NOW + 31_000;
    await expect(openVaultWithPin('wrong-pin', later)).rejects.toBeInstanceOf(WrongPinError);
    expect(await pinBlockedUntil(later)).toBe(later + 60_000);
  });
});

describe('the account keys under the lock', () => {
  it('can\'t be read from disk without the lock key, and read back the same with it', async () => {
    const { keyHex } = await openAccountKey('acc-layer');
    const raw = await createVault(PIN);
    const layer = lockLayer(await importLockKey(raw));
    await rewrapAccountKey('acc-layer', [layer], [layer]);

    const record = await getAccountRecord('acc-layer');
    expect(record?.layers).toEqual(['applock']);
    expect(hex(record!.wrapped)).not.toContain(keyHex);
    await expect(openAccountKey('acc-layer')).rejects.toBeInstanceOf(StoreKeyLayerMissingError);

    const other = lockLayer(await importLockKey(new Uint8Array(32).fill(9)));
    await expect(openAccountKey('acc-layer', [other])).rejects.toBeDefined();

    expect((await openAccountKey('acc-layer', [layer])).keyHex).toBe(keyHex);
  });

  it('come off the layer again without changing the database key', async () => {
    const { keyHex } = await openAccountKey('acc-off');
    const raw = await createVault(PIN);
    const layer = lockLayer(await importLockKey(raw));
    await rewrapAccountKey('acc-off', [layer], [layer]);
    await rewrapAccountKey('acc-off', [layer], []);
    expect((await getAccountRecord('acc-off'))?.layers).toEqual([]);
    expect((await openAccountKey('acc-off')).keyHex).toBe(keyHex);
  });
});

describe('a draft a locking window couldn\'t save', () => {
  it('can be sealed with no key, and only the lock key opens it', async () => {
    const raw = await createVault(PIN);
    const key = await importLockKey(raw);
    await sealDraft({ subject: 'Secret plan' });
    await expect(openSealedDrafts(await importLockKey(new Uint8Array(32).fill(1)))).rejects.toBeDefined();
    expect(await openSealedDrafts(key)).toEqual([{ subject: 'Secret plan' }]);
    expect(await openSealedDrafts(key)).toEqual([]);
  });
});
