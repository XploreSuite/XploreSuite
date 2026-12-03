/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * XploreSuite: one light/dark preference for the whole product. The shared XploreSuite bar
 * (public/xploresuite/xs-shell.js) owns the preference ('xs-theme': system | light | dark,
 * default system) and its toggle; this adapter keeps the console's own theme store in step.
 */
import { useUIStore } from '@admin/stores/uiStore';

type Theme = 'light' | 'dark';
interface Shell {
  theme?: () => Theme;
  setThemePreference?: (preference: 'system' | Theme) => void;
}
const shell = (): Shell | undefined => (window as unknown as { XploreSuiteShell?: Shell }).XploreSuiteShell;

let applying = false;
function apply(theme: Theme | undefined) {
  if (!theme || useUIStore.getState().theme === theme) return;
  applying = true;
  useUIStore.getState().setTheme(theme);
  applying = false;
}

window.addEventListener('xs-themechange', (e) => apply((e as CustomEvent<{ theme?: Theme }>).detail?.theme));
useUIStore.subscribe((state, prev) => {
  if (!applying && state.theme !== prev.theme) shell()?.setThemePreference?.(state.theme);
});
apply(shell()?.theme?.());
