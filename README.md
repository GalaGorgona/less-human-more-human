# Less Human, More Human

> Status: in development. Only the single-page mode (`--page`) works so far, and it saves raw axe-core results. There is no report yet.

Accessibility audits that leave the repetitive checks to the machine and the judgement to people.

An open-source tool by [Gorgona Studio](#author), created by Gala Hidalgo.

Automated tools only catch part of the accessibility problems on a website. The rest needs a person. Less Human, More Human runs the automated checks, then does what most scanners don't:

- Groups repeated issues into findings (29 images without alt text are one finding, not 29).
- Spots template issues: fix once, fixed on every page.
- Prioritises by impact on users and effort to fix, so small teams know where to start.
- Generates the manual checks a person still needs to do, based on what it found on the site.
- Covers all 55 WCAG 2.2 A and AA success criteria, with a verdict per criterion that the auditor completes in the report.

Everything runs locally. No data is sent to any server or AI service.

## Current usage (phase 1)

```
npm install
npx playwright install chromium   # one-off download, about 100 MB
node bin/cli.js https://example.com --page [--out ./lhmh-report] [--viewport mobile|desktop|both] [--lang es|en]
```

Runs axe-core (WCAG 2.0, 2.1 and 2.2, A and AA) in Chromium at 390×844 (mobile, touch) and 1366×768 (desktop), prints a summary in the terminal (failed rules per viewport, sorted by impact, with the number of affected elements), and saves the full data in `raw-results.json` and the findings (one per rule, with mobile and desktop merged) in `findings.json`. `--lang` sets the language of the messages; by default it is Spanish if your system is in Spanish, English otherwise. The summary is not a compliance result: automatic analysis only detects part of the problems. Without `--page` it exits with an error: analysing the whole website is not built yet. Tests: `npm test`.

## Planned usage

```
npx less-human-more-human https://example.com
```

## Roadmap

- **v0.1.0**: first working version (single URL, sitemap sample, HTML and JSON report).

## Author

Designed and built by Gala Hidalgo, product designer specialised in accessibility and founder of Gorgona Studio, a digital product design studio.

## License

MIT © 2026 Gala Hidalgo, Gorgona Studio. See [LICENSE](LICENSE).
