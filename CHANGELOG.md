# Changelog

All notable changes to this project are documented here. The format is based
on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-11-28

First public release.

### Added

- Browse an EHRbase CDR: overview counts, templates, patients and
  compositions rendered as labelled sections, with version history and raw FLAT.
- Field explorer: pick fields of a template, get one row per composition and
  the generated AQL.
- AQL editor with starter queries for the uploaded templates.
- Shareable hash URLs for every view; light and dark themes.
- Read-only proxy (nginx and the Vite dev server): reads in the openEHR REST
  API and AQL queries only; EHRbase credentials added server-side.
- Hardened container: strict CSP, unprivileged nginx on port 8080, works with
  a read-only root filesystem.
- Multi-arch image on GHCR with provenance and an SBOM; one-command demo with
  synthetic data (`docker compose up`).

[Unreleased]: https://github.com/pwgn/ehrbase-explorer/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/pwgn/ehrbase-explorer/releases/tag/v0.1.0
