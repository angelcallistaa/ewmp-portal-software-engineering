# Usability testing files

These files back up Section 6.4 and Appendix E of the final report.

| File | What it is | Report table |
|---|---|---|
| `klm.py` | Keystroke-Level Model (KLM) calculation for the five tasks, Excel workbook versus portal | Tables 35 and 48, Figure 21 |
| `klm.json` | Output of `klm.py` (task times and operator counts) | Tables 35 and 48 |
| `klm_chart.png` | Chart of the KLM results | Figure 21 |
| `timing.py` | Playwright script that measures the portal's response times, 10 runs per action | Table 47 |
| `timing.json` | Output of `timing.py` (mean, median and maximum per action) | Table 47 |

## How to run

KLM (needs only Python 3):

```
python3 tests/usability/klm.py
```

It prints the five tasks and the total (139.7 s in Excel, 79.5 s in the portal, 43% saving) and rewrites `klm.json`.

Response times (needs Python Playwright: `pip install playwright` then `playwright install chromium`):

1. Start the portal on a fresh database: `npm run setup`, then `npm start` (runs on http://localhost:4000).
2. In a second terminal: `python3 tests/usability/timing.py`

It rewrites `timing.json`. The figures in Table 47 were measured on version 1.0.0 (branch `v1.0-sqlite`); a new run will give close but not identical numbers, since they depend on the machine and the version.

The persona walkthroughs (Table 46) and the golden rules review (Table 49) were done by reading the running system, so they have no script.
