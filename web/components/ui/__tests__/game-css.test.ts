import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const styles = path.resolve(__dirname, '../styles');
const game = readFileSync(path.join(styles, 'game.css'), 'utf8');

describe('library game parts (styles/game.css)', () => {
  it('is part of the library stylesheet', () => {
    expect(readFileSync(path.join(styles, 'xs-ui.css'), 'utf8')).toContain('@import "./game.css";');
  });

  it('draws the cards, marks, result and inbox flash from theme tokens', () => {
    for (const part of ['.xs-game-card', '.xs-game-mark', '.xs-game-pop', '.xs-game-veil', '.xs-game-result', '.xs-game-stats', '.xs-game-inbox', '.xs-game-timer', '.xs-game-field']) {
      expect(game).toContain(part);
    }
    expect(game).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('drops the shake and the rising pops when motion is reduced', () => {
    const reduced = game.slice(game.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.xs-game-card\[data-fate="blocked"\]\s*\{\s*animation:\s*none;/);
    expect(reduced).toMatch(/\.xs-game-pop\s*\{\s*animation:\s*xs-fade-out/);
  });
});
