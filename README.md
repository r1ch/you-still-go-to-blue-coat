# You still go to Blue Coat

[ysgtb.bradi.sh](https://ysgtb.bradi.sh): GitHub Pages in front, AWS (`AWS/`) behind. No build step.

| File | What it does |
|---|---|
| `js/app.js` | The page: headline, standings, chart |
| `js/stats.js`, `js/records.js`, `js/format.js` | Totals, records and durations, tested by `npm test` |
| `js/chart.js` | Draws the chart with d3 |
| `js/session.js`, `js/api.js` | Google sign-in and API calls |
| `js/version.js` | Reloads open pages after a new build |

A new module needs a line in the import map in `_layouts/default.html`.
Backend: `cd AWS && npm run package-deploy`.
