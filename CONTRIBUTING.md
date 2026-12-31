# Contributing to CardCraft

## Report a problem

Search [existing issues](https://github.com/aniketpotabatti/CardCraft/issues) first. If the problem is new, [choose an issue form](https://github.com/aniketpotabatti/CardCraft/issues/new/choose).

For a canvas bug, start with a blank project and describe the smallest sequence that triggers it. Include the canvas dimensions and zoom level. For an export bug, include the format and scale, and say whether the problem also appears in the editor.

CardCraft stores projects locally. Back up your project before testing in a fresh browser profile. Use sample text and images in public reports. Remove API keys, review links, and private assets from screenshots and attachments.

## Prepare a change

1. Fork the repository if you need push access. Clone your fork or working repository.
2. Create a branch from an up-to-date `main` with `git switch -c fix/export-spacing`, substituting a name for your change.
3. For application changes, follow the [quick start](README.md#quick-start) with Node.js 24. Reproduce the issue before editing.
4. Add a regression test where practical. Check that it catches the original problem and passes with the fix.

## Choose checks

| Change | Suggested checks |
| --- | --- |
| Documentation or templates | Preview the Markdown, check links, and parse any YAML you edit. |
| Project state, layout, or resizing | Run `npm test` and check an existing project as well as a new one. |
| Canvas or export | Compare the editor with the exported file at the affected size and scale. Include the browser version. |

For code changes, also run `npm run lint` and `npm run build`. See [development commands](README.md#development) for browser setup. If a check fails on the base branch, include that detail in your PR.

## Submit the pull request

[GitHub Actions](.github/workflows/pull-request.yml) runs lint, the production build, unit tests, and Playwright in Chromium on each pull request. The jobs run independently on Ubuntu with Node.js 24. To reproduce the lint check locally, run `npm run lint -- --deny-warnings`. Push a new commit to rerun all four checks.

Review `git diff --cached` before committing. Leave local projects, credentials, and test output out of the commit. Push your branch and open a pull request against `main`. Explain how to verify the change and include before-and-after images for visible changes.
