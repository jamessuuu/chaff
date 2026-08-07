---
name: release
description: Cut a release end to end. Use when the user asks to ship, tag, or publish a new version.
---

# Release

Run the full gate first: `pnpm typecheck && pnpm test`.
Bump the version with `pnpm version <patch|minor|major>`.
Update the changelog: move Unreleased entries under the new heading.
Tag and push, then verify the publish workflow went green.
Never publish with a dirty working tree.
