# Security policy

## Reporting a vulnerability

Please report security problems privately, through GitHub's private vulnerability reporting for
this repository:

1. Open the repository's **Security** tab and choose **Report a vulnerability**, or go straight to
   https://github.com/XploreSuite/XploreSuite/security/advisories/new
2. Describe the problem, the version or commit you tested, and the steps to reproduce it.

Do not open a public issue, pull request or discussion for a security problem, and do not share
details publicly until a fix is released. There is no security email address; private reporting
on GitHub is the only channel.

We will acknowledge your report, keep you informed while we work on it, and credit you in the
advisory if you wish.

## Supported versions

XploreSuite is alpha software and has not had a stable release. Expect breaking changes, including
changes to how data is stored, between releases, and do not use it yet for mail you cannot afford
to lose.

| Version | Supported |
|---|---|
| Latest commit on `main` | Yes |
| 0.1.0-alpha.1 and any other earlier commits or builds | No: update to the latest `main` |

Security fixes go to `main` only.

## Scope

In scope: the code in this repository and what it builds, including

- the `xploresuite` server and its protocols (SMTP, IMAP, POP3, JMAP, CalDAV, CardDAV, WebDAV,
  ManageSieve, HTTP)
- sign-in, sessions, account and permission checks, and sharing between accounts
- the web app, the admin and account console, and the document editors
- the default configuration, the container files in the `deploy/` folder, and anything that makes the
  server contact a third party without the administrator turning it on (see
  [docs/egress.md](docs/egress.md))

Out of scope:

- problems that need an administrator account or access to the server itself, unless they let
  someone gain more access than that
- a weak setup chosen by the administrator, such as an exposed setup port or a disabled TLS
  listener
- problems in services you connect yourself (external storage, identity providers, webhooks)
- reports from automated scanners without a demonstrated impact
- denial of service through traffic volume alone

If you are unsure whether something is in scope, report it privately anyway.
