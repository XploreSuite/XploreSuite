import { render, act, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ExternalRecipientConfirmHost } from '../external-recipient-confirm';
import { useExternalRecipientConfirmStore } from '@/stores/external-recipient-confirm-store';
import { resetSendPipeline } from '@/lib/outgoing/send-pipeline';

// The listed address wraps where a printed address does (after "@", before a
// dot: components/ui/breakable-address.tsx), not mid-word: on a phone
// "vikram.shah@spicetraders.example" broke as "…exam|ple".

const ADDRESS = 'vikram.shah@spicetraders.example';

beforeEach(() => {
  useExternalRecipientConfirmStore.setState({ pending: null, queue: [] });
});
afterEach(() => {
  cleanup();
  resetSendPipeline();
});

describe('the address in the external recipient confirm', () => {
  it('carries break opportunities after the @ and before each dot, and breaks mid-word only as a last resort', () => {
    render(<ExternalRecipientConfirmHost />);
    act(() => { void useExternalRecipientConfirmStore.getState().ask([{ address: ADDRESS, domain: 'spicetraders.example', field: 'to' }]); });
    const list = document.querySelector('[data-external-recipients]');
    expect(list).not.toBeNull();
    const line = [...list!.querySelectorAll('li > *')].find((el) => el.textContent === ADDRESS) as HTMLElement | undefined;
    expect(line, 'the address is listed whole').toBeDefined();
    expect(line!.innerHTML).toBe('vikram<wbr>.shah@<wbr>spicetraders<wbr>.example');
    expect(line!.className).toContain('[overflow-wrap:break-word]');
    expect(line!.className).not.toContain('[overflow-wrap:anywhere]');
  });
});
