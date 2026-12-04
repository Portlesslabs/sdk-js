# Changesets

Every user-facing change needs a changeset. Run `pnpm changeset`, pick the bump type and describe the change.
On merge to `main` the release workflow opens a "Version Packages" PR; merging that PR publishes to npm with provenance.
