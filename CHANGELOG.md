# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Initial `@helcim-mcp/core` package: typed Helcim API client with
  normalized errors, rate-limit handling, idempotency awareness, and secret
  redaction.
- Initial `@helcim-mcp/server` package: MCP server exposing 13 read-only
  Helcim tools (connection test, customers, invoices, card transactions, card
  batches, payment plans, subscriptions).
- Initial `@helcim-mcp/webhooks` package: Helcim webhook verifier with
  HMAC-SHA256 signature verification, timestamp validation, replay
  protection, constant-time comparison, and typed event parsing.
- Initial `@helcim-mcp/fixtures` package: deterministic mock responses and
  webhook test vectors.
- Read-only-by-default safety model. No write or money-moving tools exist.
- Comprehensive test suite: unit, HTTP client (mock fetch), webhook
  signature, error handling, pagination, idempotency, redaction,
  write-safety, and MCP tool schema tests.
- Documentation: README, SECURITY, CONTRIBUTING, architecture, environment
  reference, troubleshooting, examples.
- CI/CD: GitHub Actions for lint, format, typecheck, tests, build, and
  dependency audit (no secrets required for PR CI).
