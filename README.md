# gitwho

**[Live website on Vercel ↗](https://gitwho-five.vercel.app)**

**Find out whether your own commits are leaking your real email address — and what that address reveals about you.**

[![license](https://img.shields.io/badge/license-MIT-2dd4bf?style=flat-square)](./LICENSE)
[![dependencies](https://img.shields.io/badge/dependencies-0-2dd4bf?style=flat-square)](./package.json)
[![node](https://img.shields.io/badge/node-%3E%3D18-2dd4bf?style=flat-square)](./package.json)
[![CI](https://github.com/ADII1205/Gitwho/actions/workflows/ci.yml/badge.svg)](https://github.com/ADII1205/Gitwho/actions/workflows/ci.yml)

**[Read the guide →](https://adii1205.github.io/Gitwho/)** — how the leak works, what an email reveals, and the three-command fix.

---

GitHub serves every commit as a raw patch. Append `.patch` to any commit URL and the
first header is the author's identity:

```console
$ curl -s https://github.com/you/repo/commit/4c1f2a9.patch | head -4

From 4c1f2a9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39 Mon Sep 17 00:00:00 2001
From: Your Name <your.real.inbox@gmail.com>
Date: Tue, 8 Dec 2026 22:40:34 +0530
Subject: [PATCH] chore: add community health files
```

No login, no token, no exploit. If you never configured a noreply address, that inbox is
public and has been indexed. `gitwho` tells you where it is and how to close it.

```console
$ gitwho audit --all ~/code

/home/you/code/project-a
  exposed   you@gmail.com                       (900 commits, last 2026-12-07)
/home/you/code/project-b
  noreply   12345678+you@users.noreply.github.com  (3 commits, last 2026-12-09)

1 author email exposed across 2 repos.
```

## What an exposed address tells someone

It is not one fact — it is a **join key**. A single address links:

| Signal | Why it matters |
| --- | --- |
| Display name in the header | Turns a handle into a real, searchable person |
| Local part (`first.last`, birth year, college) | Leaks identity, age, institution |
| Domain (`@company.com`) | Proves employment and dates it |
| Presence on Gravatar, forums, registries | Builds a cross-service profile from public data |
| Breach indexes | Answers "was this address in a leak?" in one query |
| Provider and handle style | Dates the account, hints at region |

The realistic outcome is not a targeted hack. It is credible phishing ("your GitHub token
expired") and credential stuffing against an address that is verifiably yours.

## Install

No dependencies. Node 18 or newer.

```bash
git clone https://github.com/ADII1205/Gitwho.git
cd Gitwho
node bin/gitwho.mjs --help
```

Optionally expose it on your PATH:

```bash
npm link
gitwho --help
```

## Commands

### `gitwho commit <url|owner/repo@sha>`

Fetches `https://github.com/<owner>/<repo>/commit/<sha>.patch`, parses `From`, `Date` and
`Subject`, and returns a verdict on the address.

```console
$ gitwho commit https://github.com/ADII1205/Gitwho/commit/f5f1fb6

repo    ADII1205/Gitwho
commit  f5f1fb6...
date    Thu, 10 Dec 2026 ...
subject feat: audit your own commits for exposed email addresses

author  Example Developer
email   109074991+ADII1205@users.noreply.github.com
status  noreply — GitHub relay address, nothing personal leaked
```

Accepts the shapes you actually copy:

```
https://github.com/owner/repo/commit/<sha>
https://github.com/owner/repo/commit/<sha>.patch
owner/repo@<sha>
```

### `gitwho audit [path] [--all]`

Walks local history with `git log --all`, groups every commit by author email, and flags
anything that is not `@users.noreply.github.com`.

`--all` also descends into direct subdirectories that are git repositories — handy for a
`~/code` folder full of clones.

The audit only sees history available in each local clone. A shallow clone may omit
older exposed addresses, and repositories nested more than one directory below the
scan root are not discovered. Repositories whose `git log` fails are skipped, so a
clean report is not proof that every repository was successfully audited.

### `gitwho serve [path] [--port=4190]`

The same audit, in a page. It starts on `http://127.0.0.1:4190` and resolves the identity
from each repository's `git config` (using a repository-local setting when present, or the
global setting otherwise). It lists commits authored under that repository's resolved
identity, each linking to its public `.patch` URL.

```console
$ gitwho serve ~/code

gitwho  C:\Users\you\code
identity  Your Name <you@gmail.com>
status    EXPOSED — the page lists every affected commit

  http://127.0.0.1:4190
  Bound to 127.0.0.1. No username field: the target comes from git config.
```

**Why there is no username box.** A field that takes a handle and returns an address is a
harvester, whether it is a CLI flag or an input element. `serve` gets its target from the
machine instead: to audit somebody else you would have to already know their email, which
is the thing you were trying to find. The page is bound to loopback, sends `noindex`, and
carries no telemetry — it exists so the person who owns the commits can see them.

### Flags

| Flag | Effect |
| --- | --- |
| `--json` | Machine-readable output |
| `--all` | With `audit`, scan immediate subdirectory repos |
| `--port=<n>` | With `serve`, the loopback port (default `4190`) |
| `--help` | Usage |

## Check every push, automatically

The audit is also a reusable GitHub Action. Drop this into a repository and every push
reports exposed addresses in the Actions job summary — no server, no secrets, no install:

```yaml
# .github/workflows/email-audit.yml
name: Email audit

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  audit:
    uses: ADII1205/Gitwho/.github/workflows/email-audit.yml@main
    with:
      path: '.'
      fail-on-exposed: false   # flip to true once history is clean
```

The summary looks like this:

> **1** author address exposed in public git history.
>
> | Repository | Email | Commits | Last seen |
> | --- | --- | ---: | --- |
> | `repo` | `you@gmail.com` | 12 | 2026-12-08 |

Set `fail-on-exposed: true` after you have cleaned up, and any future commit made with a
real address breaks the build instead of quietly leaking. A ready-to-copy version lives in
[`examples/email-audit.yml`](./examples/email-audit.yml).

Only `contents: read` is required. The workflow checks out with `fetch-depth: 0`, because
auditing history from a shallow clone would only ever see the latest commit.

## Fixing what it finds

1. **Stop future leaks**
   ```bash
   # GitHub → Settings → Emails → "Keep my email addresses private"
   git config --global user.email "12345678+you@users.noreply.github.com"
   git config --global user.useConfigOnly true
   ```

   `useConfigOnly` is the one that matters. Without it, git silently invents an address
   from your hostname rather than refusing to commit.

2. **Already-pushed commits** — only a history rewrite removes them:
   ```bash
   git filter-repo --email-callback \
     'return email.replace(b"you@gmail.com", b"12345678+you@users.noreply.github.com")'
   ```
   Force-push after. This is mitigation, not erasure: forks keep old objects and GitHub
   caches rendered patches.

## What this deliberately does not do

This is a privacy audit, not a harvesting tool. There is:

- no username → email lookup,
- no "list every author in a repo" mode,
- no pagination across someone else's commit history,
- no bulk or CSV export.

One commit at a time, or your own repositories. If you need to contact a maintainer, use
their `SECURITY.md`, a private vulnerability report, or the contact they publish on their
profile.

## Project layout

```
bin/gitwho.mjs        CLI: argument parsing, rendering, remediation text
lib/patch.mjs         .patch parsing, email classification, URL handling
lib/audit.mjs         git log reader, per-email summariser
lib/identity.mjs      git config identity, remote parsing, per-email commits
lib/server.mjs        the loopback report page behind `gitwho serve`
scripts/summary.mjs   GitHub Actions job-summary renderer
test/                 node:test suites
examples/             copy-paste workflow for other repositories
docs/                 the guide served on GitHub Pages
```

## Tests

```bash
node --test
```

CI runs the suite on Node 20 and 22, then audits the repository against itself — the
project enforces its own advice. Its own commits use
`109074991+ADII1205@users.noreply.github.com`.

## License

MIT.
