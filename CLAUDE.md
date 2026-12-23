# Notes for working on this site

## Version number: change it with EVERY update (asked for by the owner)

Every commit pushed to main must raise `"version"` in `package.json` (shown in Staff → Server as
`v1.2.0 · update <code>`) and add a line to `CHANGELOG.md`. Format MAJOR.MINOR.PATCH:

- **First number (MAJOR): big updates.** A new section of the site or a major redesign,
  e.g. a whole new staff tab or a new way the site works. Reset the other two: 1.4.2 → 2.0.0.
- **Second number (MINOR): small updates.** A new feature, setting, button or wording/look change.
  Reset the last number: 1.2.3 → 1.3.0.
- **Last number (PATCH): bug fixes only.** Something that was supposed to work and didn't.
  1.2.0 → 1.2.1.

One push = one version. If a push has both a feature and fixes, use the bigger kind (MINOR).
Pure data changes made in Staff don't count; only changes to the site's files do.

## Working on the site

- Live site: rentalsaroundtown.com, running on the owner's Windows PC, which installs new commits
  from GitHub main by itself every few minutes.
- The owner isn't a programmer: explain changes in plain words.
- The website only collects leads; staff call, text or email customers. It never replies itself.
