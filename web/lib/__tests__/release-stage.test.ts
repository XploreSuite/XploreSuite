import { describe, expect, it } from 'vitest';
import { releaseStage } from '@/lib/release-stage';
import { XS_VERSION } from '@/components/xploresuite/xs-brand.generated';

describe('releaseStage', () => {
  it('names the stage of a pre-release', () => {
    expect(releaseStage('0.1.0-alpha.1')).toBe('alpha');
    expect(releaseStage('1.2.0-beta.3')).toBe('beta');
    expect(releaseStage('2.0.0-rc.1')).toBe('rc');
  });

  it('shows nothing for a stable version', () => {
    expect(releaseStage('0.1.0')).toBeNull();
    expect(releaseStage('1.2.0+build.7')).toBeNull();
  });

  it('accepts a bare stage, any case, a leading v and build metadata', () => {
    expect(releaseStage('1.0.0-alpha')).toBe('alpha');
    expect(releaseStage('v1.0.0-RC.2')).toBe('rc');
    expect(releaseStage('1.0.0-beta.1+abc123')).toBe('beta');
  });

  it('claims no stage for an unknown pre-release or a version that is not semver', () => {
    expect(releaseStage('9.9.9-fork')).toBeNull();
    expect(releaseStage('1.0.0-alphabet')).toBeNull();
    expect(releaseStage('1.0-alpha')).toBeNull();
    expect(releaseStage('alpha')).toBeNull();
    expect(releaseStage('')).toBeNull();
    expect(releaseStage(null)).toBeNull();
    expect(releaseStage(undefined)).toBeNull();
  });

  it('reads the product version (brand/brand.json) without a second copy of it', () => {
    const pre = /^\d+\.\d+\.\d+-([^.+]+)/.exec(XS_VERSION)?.[1]?.toLowerCase() ?? null;
    expect(releaseStage(XS_VERSION)).toBe(pre && ['alpha', 'beta', 'rc'].includes(pre) ? pre : null);
  });
});
