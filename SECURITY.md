# Security Policy

## Reporting a vulnerability

Please report security issues privately to **matur74@inbox.ru**.
Do not open a public issue for a vulnerability.

Please include:

- the repository and the commit or version affected;
- steps to reproduce;
- the impact you expect;
- a suggested fix, if you have one.

I will confirm receipt and keep you updated. These repositories are portfolio
projects maintained by one person, so please allow reasonable time before any
public disclosure.

## Scope

Only the latest state of the default branch is supported. Demo credentials,
sample data and local-only configuration are not security issues by themselves.

## What is already in place

- secret scanning and push protection;
- CodeQL code scanning on every push;
- protected default branches (no force push, no deletion).
