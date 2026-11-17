# Less Human, More Human

> Status: in development. This version does not audit anything yet.

Accessibility audits that leave the repetitive checks to the machine and the judgement to people.

An open-source tool by [Gorgona Studio](#author), created by Gala Hidalgo.

Automated tools only catch part of the accessibility problems on a website. The rest needs a person. Less Human, More Human runs the automated checks, then does what most scanners don't:

- Groups repeated issues into findings (29 images without alt text are one finding, not 29).
- Spots template issues: fix once, fixed on every page.
- Prioritises by impact on users and effort to fix, so small teams know where to start.
- Generates the manual checks a person still needs to do, based on what it found on the site.
- Covers all 55 WCAG 2.2 A and AA success criteria, with a verdict per criterion that the auditor completes in the report.

Everything runs locally. No data is sent to any server or AI service.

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
