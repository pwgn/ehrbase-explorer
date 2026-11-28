# Security

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub:
**Security → Report a vulnerability** on
[pwgn/ehrbase-explorer](https://github.com/pwgn/ehrbase-explorer/security/advisories/new).
Don't open a public issue. You should get a reply within a week.

Of particular interest: any way to get a write, or a request outside the
openEHR REST API, past the read-only proxy; anything that leaks the EHRbase
credentials to the browser; and anything that makes the app load from or send
data to another origin.

## Supported versions

Only the latest release gets fixes.

## What this project is, and isn't

- **Not a medical device**, and not for clinical decision-making. It's a tool
  for developers and data people inspecting an openEHR CDR.
- **No authentication of its own.** Anyone who can reach the app can read
  everything the configured EHRbase account can read. Restricting access
  (localhost, VPN, an authenticating reverse proxy) is up to whoever runs it,
  and isn't a vulnerability in this project.
- **Read-only by design.** The proxy refuses everything but reads and AQL
  queries, but AQL can still read any data the account can. Use an EHRbase
  account with the least access that works.
- **Use synthetic data** for demos and bug reports. Never paste real patient
  data into an issue.
