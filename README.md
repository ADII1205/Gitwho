# gitwho

**See the identity a commit actually carries — and find out whether your own repos are leaking your real email address.**

Every GitHub commit is readable as a raw patch by appending `.patch` to its URL. The
`From:` header in that patch contains the author's email. If you never configured a
noreply address, that is your personal inbox, published in public git history and
indexable by anyone.

`gitwho` shows you the header for a single commit, and audits your own repositories for
addresses you probably did not mean to publish.

```console
$ gitwho commit https://github.com/ADII1205/skinline/commit/4c1f2a9

repo    ADII1205/skinline
commit  4c1f2a9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39
date    Tue, 8 Dec 2026 22:40:34 +0530
subject chore: add community health files and CI workflow

author  Adhiraj Bhintade
email   adhirajbhintade@gmail.com
status  EXPOSED — a real mailbox, readable by anyone
```

## What it deliberately does not do

This is a privacy tool, not a harvesting tool. There is:

- no username → email lookup,
- no "list every author in a repo" mode,
- no pagination across someone else's commit history,
- no bulk export.

One commit at a time, or your own repositories. If you need to contact a maintainer,
use the `SECURITY.md`, a private vulnerability report, or the contact they chose to
publish on their profile — not a scraper.

## Install

No dependencies. Node 18 or newer.

```bash
git clone https://github.com/ADII1205/gitwho.git
cd gitwho
node bin/gitwho.mjs --help
```

Make it global if you like:

```bash
npm link
gitwho --help
```

## Commands

### `gitwho commit <url|owner/repo@sha>`

Fetches `https://github.com/<owner>/<repo>/commit/<sha>.patch` and prints the parsed
`From`, `Date`, `Subject` and a verdict on the address.

Accepts the shapes you actually copy from the address bar:

```
https://github.com/owner/repo/commit/<sha>
https://github.com/owner/repo/commit/<sha>.patch
owner/repo@<sha>
```

Add `--json` for machine output.

### `gitwho audit [path] [--all]`

Walks local git history with `git log --all` and groups every commit by author email,
flagging addresses that are not `@users.noreply.github.com`.

```console
$ gitwho audit --all ~/code

/home/you/code/skinline
  exposed   you@gmail.com        (14 commits, last 2026-12-08)
  noreply   123+you@users.noreply.github.com  (2 commits, last 2026-12-09)
```

Add `--json` for machine output.

## Fixing what it finds

1. **Stop future leaks**
   ```bash
   GitHub → Settings → Emails → "Keep my email addresses private"
   git config --global user.email "<id>+<username>@users.noreply.github.com"
   git config --global user.useConfigOnly true
   ```
   `useConfigOnly` is the important one: it makes git refuse to commit if no email is
   configured, instead of silently guessing one from the hostname.

2. **Already-pushed commits** — only history rewriting removes them:
   ```bash
   git filter-repo --email-callback \
     'return email.replace(b"you@gmail.com", b"<id>+<username>@users.noreply.github.com")'
   ```
   Force-push afterwards. Note that forks keep the old objects, and GitHub caches
   rendered patches, so treat this as mitigation rather than erasure.

## How the leak works

A commit object stores `author` and `committer` as `Name <email> <timestamp>`. GitHub
serves the object as a mbox-style patch; the first header is the author identity.

```
From 4c1f2a9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39 Mon Sep 17 00:00:00 2001
From: Adhiraj Bhintade <adhirajbhintade@gmail.com>
Date: Tue, 8 Dec 2026 22:40:34 +0530
Subject: [PATCH] chore: add community health files and CI workflow
```

Nothing is exploited here — the data is served by design, to anyone, without
authentication. The tool just makes it visible to the person it belongs to.

## Tests

```bash
node --test
```

## License

MIT.
