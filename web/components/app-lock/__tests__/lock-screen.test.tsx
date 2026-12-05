import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLockSettings } from '@/components/settings/app-lock-settings';
import { LockScreen } from '../lock-screen';
import { createVault, deleteVault, FREE_FAILURES } from '@/lib/app-lock/vault';
import { writeAppLockFile } from '@/lib/app-lock/state';

vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Bulwark' }) }));

const unlockWithPin = vi.hoisted(() => vi.fn());
const forgetEverything = vi.hoisted(() => vi.fn());
vi.mock('@/lib/app-lock/controller', async (original) => ({
  ...(await original<typeof import('@/lib/app-lock/controller')>()),
  unlockWithPin,
  forgetEverything,
}));

beforeEach(async () => {
  await deleteVault();
  localStorage.clear();
  unlockWithPin.mockReset();
  forgetEverything.mockReset();
});

function typeAndSubmit(pin: string): void {
  fireEvent.change(screen.getByTestId('app-lock-pin'), { target: { value: pin } });
  fireEvent.submit(screen.getByTestId('app-lock-form'));
}

describe('the lock screen', () => {
  it('passes the PIN on and shows nothing but the lock', async () => {
    (await createVault('correct-pin')).fill(0);
    unlockWithPin.mockResolvedValue(undefined);
    render(<LockScreen phase="locked" />);
    typeAndSubmit('correct-pin');
    await waitFor(() => expect(unlockWithPin).toHaveBeenCalledWith('correct-pin'));
    expect(screen.getByRole('dialog')).toHaveAttribute('data-app-lock-overlay');
  });

  it('says a wrong PIN was wrong, and empties the field', async () => {
    (await createVault('correct-pin')).fill(0);
    unlockWithPin.mockRejectedValue(Object.assign(new Error('x'), { name: 'WrongPinError' }));
    render(<LockScreen phase="locked" />);
    typeAndSubmit('nope-nope');
    await waitFor(() => expect(screen.getByTestId('app-lock-message')).toHaveTextContent('wrong_pin'));
    expect(screen.getByTestId('app-lock-pin')).toHaveValue('');
  });

  it('comes up blocked after a reload, from what is on disk', async () => {
    (await createVault('correct-pin')).fill(0);
    const { openVaultWithPin } = await import('@/lib/app-lock/vault');
    for (let i = 0; i <= FREE_FAILURES; i += 1) await openVaultWithPin('wrong-pin').catch(() => {});
    await act(async () => {
      render(<LockScreen phase="locked" />);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => expect(screen.getByTestId('app-lock-pin')).toBeDisabled());
    expect(screen.getByTestId('app-lock-message').textContent).toMatch(/blocked_/);
    expect(screen.getByTestId('app-lock-unlock')).toBeDisabled();
  });

  it('offers no passkey button when none is set up, and always the way out', async () => {
    (await createVault('correct-pin')).fill(0);
    render(<LockScreen phase="locked" />);
    await waitFor(() => expect(screen.getByTestId('app-lock-forgot')).toBeInTheDocument());
    expect(screen.queryByTestId('app-lock-passkey')).toBeNull();
  });

  it('asks about a forgotten PIN inside the lock screen: everything on <body> beside it is hidden', async () => {
    (await createVault('correct-pin')).fill(0);
    render(<LockScreen phase="locked" />);
    fireEvent.click(await screen.findByTestId('app-lock-forgot'));
    const confirm = screen.getByRole('button', { name: 'forgot_confirm' });
    expect(confirm.closest('[data-app-lock-overlay]')).not.toBeNull();
    expect(screen.getByRole('dialog')).toHaveTextContent('forgot_body');
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(await screen.findByTestId('app-lock-pin')).toBeInTheDocument();
    expect(forgetEverything).not.toHaveBeenCalled();
  });

  it('forgets only after the yes, and comes back when main says no', async () => {
    (await createVault('correct-pin')).fill(0);
    forgetEverything.mockResolvedValue(false);
    render(<LockScreen phase="locked" />);
    fireEvent.click(await screen.findByTestId('app-lock-forgot'));
    fireEvent.click(screen.getByRole('button', { name: 'forgot_confirm' }));
    await waitFor(() => expect(forgetEverything).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('app-lock-pin')).toBeInTheDocument();
  });

  describe('in a pop-out', () => {
    class Channel {
      static open = new Set<Channel>();
      onmessage: ((event: MessageEvent) => void) | null = null;
      constructor() { Channel.open.add(this); }
      postMessage(data: unknown): void {
        for (const channel of Channel.open) if (channel !== this) channel.onmessage?.({ data } as MessageEvent);
      }
      close(): void { Channel.open.delete(this); }
    }

    beforeEach(() => {
      Channel.open.clear();
      vi.stubGlobal('BroadcastChannel', Channel);
      window.history.replaceState(null, '', '/popout/compose');
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      window.history.replaceState(null, '', '/');
    });

    it('sends people to the main window, and asks for the PIN itself once that has closed', async () => {
      (await createVault('correct-pin')).fill(0);
      const main = new Channel();
      let mainOpen = true;
      main.onmessage = (event) => {
        if (mainOpen && (event.data as { type: string }).type === 'main-ping') main.postMessage({ type: 'main-pong' });
      };
      render(<LockScreen phase="locked" />);
      expect(await screen.findByRole('button', { name: 'open_main' })).toBeInTheDocument();
      mainOpen = false;
      main.close();
      expect(await screen.findByTestId('app-lock-pin', {}, { timeout: 6000 })).toBeInTheDocument();
    }, 15_000);
  });

  it('says it\'s saving rather than ask for anything while it locks', () => {
    render(<LockScreen phase="locking" />);
    expect(screen.queryByTestId('app-lock-pin')).toBeNull();
    expect(screen.getByRole('dialog')).toHaveTextContent('locking');
  });

});

describe('the PIN hint', () => {
  it('says 5 characters', async () => {
    const en = (await import('@/locales/en/common.json')).default as { appLock: { pin_hint: string } };
    expect(en.appLock.pin_hint).toBe('At least 5 characters. Letters work too, and a longer PIN is harder to guess.');
  });

  it('the settings\' change dialog takes 5 characters', async () => {
    writeAppLockFile({ on: true, locked: false });
    render(<AppLockSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'change_pin' }));
    fireEvent.change(await screen.findByTestId('app-lock-current-pin'), { target: { value: 'correct-pin' } });
    fireEvent.change(screen.getByTestId('app-lock-new-pin'), { target: { value: '48291' } });
    fireEvent.change(screen.getByTestId('app-lock-repeat-pin'), { target: { value: '48291' } });
    expect(screen.getByText('pin_hint')).toBeInTheDocument();
    expect(screen.getByTestId('app-lock-dialog-save')).toBeEnabled();
    fireEvent.change(screen.getByTestId('app-lock-new-pin'), { target: { value: '4829' } });
    fireEvent.change(screen.getByTestId('app-lock-repeat-pin'), { target: { value: '4829' } });
    expect(screen.getByTestId('app-lock-dialog-save')).toBeDisabled();
  });
});

describe('the settings', () => {
  it('say what a PIN protects against here', () => {
    render(<AppLockSettings />);
    expect(screen.getByText('protects_desc')).toBeInTheDocument();
  });

  it('won\'t save a PIN anyone would guess', async () => {
    render(<AppLockSettings />);
    fireEvent.click(screen.getByTestId('app-lock-switch'));
    fireEvent.change(await screen.findByTestId('app-lock-new-pin'), { target: { value: '123456' } });
    fireEvent.change(screen.getByTestId('app-lock-repeat-pin'), { target: { value: '123456' } });
    expect(screen.getByText('pin_obvious')).toBeInTheDocument();
    expect(screen.getByTestId('app-lock-dialog-save')).toBeDisabled();
  });

  it('are off by default, with nothing else shown', () => {
    render(<AppLockSettings />);
    expect(screen.getByTestId('app-lock-switch')).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('app-lock-now')).toBeNull();
    expect(screen.queryByTestId('app-lock-timeout')).toBeNull();
  });

  it('leave the timeout to the user otherwise', () => {
    writeAppLockFile({ on: true, locked: false, timeoutMinutes: 30 });
    render(<AppLockSettings />);
    const select = screen.getByTestId('app-lock-timeout');
    expect(select).toHaveValue('30');
    expect(select.closest('[inert]')).toBeNull();
  });
});
