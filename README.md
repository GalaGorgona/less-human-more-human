# Less Human, More Human

Accessibility audits that leave the repetitive checks to the machine and the judgement to people.

**[Usage guide](https://galagorgona.github.io/less-human-more-human/usage-guide.html)** · [Guía de uso en español](https://galagorgona.github.io/less-human-more-human/guia-de-uso.html)

Example reports (built on the W3C *Before and After* demo): [technical report](https://galagorgona.github.io/less-human-more-human/example/en/report.html) · [client summary](https://galagorgona.github.io/less-human-more-human/example/en/summary.html) · [informe en español](https://galagorgona.github.io/less-human-more-human/example/es/report.html)

An open-source tool by [Gorgona Studio](#author), created by Gala Hidalgo.

Automated tools only catch part of the accessibility problems on a website. The rest needs a person. Less Human, More Human runs the automated checks, then does what most scanners don't:

- Groups repeated issues into findings (29 images without alt text are one finding, not 29).
- Spots template issues: fix once, fixed on every page.
- Prioritises by impact on users and effort to fix, so small teams know where to start.
- Generates the manual checks a person still needs to do, based on what it found on the site.
- Covers all 55 WCAG 2.2 A and AA success criteria, with a verdict per criterion that the auditor completes in the report.

Everything runs locally. No data is sent to any server or AI service.

## Usage

Requires Node.js 20 or later.

```
npx less-human-more-human https://example.com [options]
```

The analysis runs in Chromium, which is not bundled with the package. The first time, if it is missing, the tool stops and prints the exact command to download it once (about 100 MB), like `npx playwright@<version> install chromium`. Use that exact version: a different one downloads a Chromium the tool cannot use. Then run the same command again.

By default it analyses a representative sample of the website (up to 20 pages): it reads the sitemap (`/sitemap.xml` or the one in `robots.txt`, including sitemap indexes) or, without one, the pages linked from the menu and footer, and picks the home page, your critical path pages, one page per page type, contact, legal, accessibility and search pages if they exist, a made-up URL to test the 404 page, and the rest at random with a fixed seed. Websites with language prefixes (`/es/`, `/en/`) are sampled in one language plus the home page of each other language.

| Option | What it does |
|---|---|
| `--page` | Analyse only the URL you give |
| `--sitemap <url>` | Use this sitemap |
| `--urls <file>` | Analyse the URLs in a file (one per line) instead of the automatic sample; `--max-pages` does not apply |
| `--max-pages <n>` | Page limit (default 20) |
| `--critical <urls>` | Critical path pages, comma separated, in order |
| `--respect-robots` | Respect the `Disallow` rules of `robots.txt` |
| `--out <folder>` | Where to save the results (default `./lhmh-report`) |
| `--viewport mobile\|desktop\|both` | Screen size (default both: 390×844 touch and 1366×768) |
| `--depth quick\|full` | `quick`: only the essential assisted checks; Tab walk and 320 px reflow only on the home page and critical path (default `full`) |
| `--auditor "<name>"` | Name of the person who signs the audit; it appears in the header of the reviewed client summary (and only there) |
| `--lang es\|en` | Language of the messages (default: Spanish if your system is in Spanish, English otherwise) |

It detects components (forms, modals, video, cookie banners...) and prints the manual checks that apply. It runs axe-core (WCAG 2.0, 2.1 and 2.2, A and AA) in Chromium, at most two pages at a time. It prints the pages analysed and why each one entered the sample, and saves `raw-results.json` (everything, including the sample and the linked documents it found) and `findings.json` (grouped findings, where to start, components found and the manual checks). It also lists third-party content, linked documents and the accessibility statement (detected, not audited), measures page weight, and writes `report.json` with a coverage matrix of the 55 WCAG 2.2 A/AA criteria (the tool never marks a criterion as met). It also writes `report.html`: one self-contained, accessible file (no external requests) with the summary, where to start, findings, manual checks, the coverage matrix and the rest of the sections. In the matrix a person can set each verdict and add notes (saved in the browser), export them to JSON and import them again, or switch to a final version without the editing controls. Screenshots are embedded in the HTML while they weigh less than about 5 MB in total; past that, `report.html` points to the `screenshots/` and `images/` folders and the terminal says so. Assisted checks (Tab walk, 320 px reflow, 200% zoom and text spacing, consistency between pages, skip link, image/link/heading lists) gather evidence and never mark anything as passing; screenshots go to `screenshots/`, thumbnails to `images/` and the lists to `review-lists.json`. The summary is not a compliance result: automatic analysis only detects part of the problems. Tests: `npm test`.

**Reports.** `report.html` is the technical report: findings, a manual-checks list (grouped in ten work sessions, each listing its pages once; every check has a step-by-step checklist, a proposal from the tool — "does not meet", "no signs" or "needs your review" — and "Confirm" and "Change" buttons, plus a keyboard-driven review mode that shows one check at a time; the tool never proposes "meets"; no time estimates are shown), the coverage matrix where the person auditing sets the verdicts, and a button "Export client summary" that downloads the reviewed `summary.html` with those verdicts, the export date and the `--auditor` name. Every run also writes a preliminary `summary.html`: plain language, nobody has reviewed it, and the pending criteria are described as "to review by hand", not as failures.

## Responsible use

Use this tool only on websites you own or have permission to audit.

- **`robots.txt`:** by default the tool reads it only to find the sitemap and does **not** apply its `Disallow` rules, because it is meant for sites you are allowed to audit. Use `--respect-robots` to honour them. The report states which mode was used.
- **Light touch:** it never submits a form on a real website, not even with test data; it analyses at most two pages at a time and gives up on a page that takes too long.
- **Everything is local:** nothing you analyse is sent to any server or AI service.
- **Not a compliance result:** automatic analysis detects only part of the accessibility problems. The report never gives a score and never says a website complies with WCAG, EN 301 549 or the European Accessibility Act.

## Roadmap

- **v0.1.0**: first release (sitemap sample, template detection, prioritisation, manual and assisted checks, coverage matrix, HTML and JSON report, client summary).
- **Later**: automatic analysis of states (open menus, modals, form errors), website type detection and contrast of borders and icons.

## Author

Designed and built by Gala Hidalgo, product designer specialised in accessibility and founder of Gorgona Studio, a digital product design studio.

## Contact

[hello@gorgona.studio](mailto:hello@gorgona.studio)

## License

MIT © 2026 Gala Hidalgo, Gorgona Studio. See [LICENSE](LICENSE).
