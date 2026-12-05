## What this changes

<!-- What changed and why. Link the issue it fixes, for example "Fixes #123". -->

## How it was tested

<!-- Which sections of tests/run-all.sh you ran (for example `--only web-unit,ui-library` as the option) and
anything you checked by hand. Say which sections you could not run and why. -->

## Checklist

- [ ] The title follows the commit style in CONTRIBUTING.md (it becomes the squash-merge commit message)
- [ ] Tests added or updated, and the relevant `tests/run-all.sh` sections pass
- [ ] Brand check passes with `tests/brand-check.sh` and there are no names of the projects XploreSuite started from in user-facing text
- [ ] UI uses the component library in `web/components/ui` and theme tokens from `brand/brand.json` and works in all themes, light and dark; `tests/check-ui-library.py` and `tests/check-design-tokens.py` pass
- [ ] New code and dependencies are under licences compatible with AGPL-3.0-only
- [ ] Every commit is signed off under the Developer Certificate of Origin with `git commit -s`
- [ ] Documentation updated if behaviour, configuration or outbound connections changed
