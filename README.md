# Termoficare Bucuresti - Flat Data

[![Scrape health](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FFlorinPopaCodes%2Ftermoficare-data%2Fmain%2Fdata%2Fhealth.json)](https://github.com/FlorinPopaCodes/termoficare-data/issues?q=is%3Aissue+label%3Ascrape-health)

Automated tracking of Bucharest district heating system status, kept as [flat data](https://githubnext.com/projects/flat-data) in git.

## Outages

Two utilities are tracked: **heating** (INC) and **domestic hot water** (ACC). Each map covers one year of one utility. Every cell is one day, and its color shows how many outages were active that day: near-black means none were observed, and the yellow-to-red scale deepens as the count rises. The scale is shared across all years of a utility, so equal color means equal severity in any year. Grey cells are days with no usable data — the system's state that day is unknown, which is not the same as a day with zero outages.

### 2027

![2027 heating outages](images/episodes-inc-2027.svg)

![2027 hot water outages](images/episodes-acc-2027.svg)

### 2026

![2026 heating outages](images/episodes-inc-2026.svg)

![2026 hot water outages](images/episodes-acc-2026.svg)

### 2025

![2025 heating outages](images/episodes-inc-2025.svg)

![2025 hot water outages](images/episodes-acc-2025.svg)

### 2024

![2024 heating outages](images/episodes-inc-2024.svg)

![2024 hot water outages](images/episodes-acc-2024.svg)

### 2023

![2023 heating outages](images/episodes-inc-2023.svg)

![2023 hot water outages](images/episodes-acc-2023.svg)

### 2022

![2022 heating outages](images/episodes-inc-2022.svg)

![2022 hot water outages](images/episodes-acc-2022.svg)

### 2021

![2021 heating outages](images/episodes-inc-2021.svg)

![2021 hot water outages](images/episodes-acc-2021.svg)

## Estimate reliability

CMTEB posts a restoration estimate for most outages. Each point is the share of the estimates posted that month that were met — restoration observed at or before the estimated time, with no grace period. Hollow points are provisional: some of that month's outages are still running, so the value can move as they resolve (it usually reads high at first, because quickly-fixed outages settle their scores soonest). Months with fewer than 20 scored estimates are not drawn.

![On-time trend](images/on-time-trend.svg)

## Outage duration

How long outages last, month by month: the median (p50), p90 and p99 of the durations of outages that began that month, from first sighting to observed restoration. The time scale is logarithmic — typical outages resolve in hours, the worst run for weeks. Hollow points are provisional: some of that month's outages are still running, and the percentiles can still move as those resolve — the still-running outages tend to be the long ones, so the tail is usually understated at first. Months with fewer than 100 closed outages for a utility are not drawn, which is why the heating panel goes quiet each summer.

![Duration trend](images/duration-trend.svg)

## Data Source

- **URL**: https://www.cmteb.ro/functionare_sistem_termoficare.php
- **Update frequency**: Every 15 minutes
- **Format**: Raw HTML

## View Data

Use [Flat Viewer](https://flatgithub.com/FlorinPopaCodes/termoficare-data) to browse the data interactively.

## How It Works

A **scraper**, a machine outside GitHub Actions because CMTEB blocks GitHub's IP ranges ([ADR 0004](docs/adr/0004-scraping-runs-outside-github-actions.md)), fetches the heating status page every 15 minutes and commits any changes to this repository. GitHub Actions then derives the outage datasets daily and watches scrape health.

To run a scraper, give the machine push access to this repository and a `gh` login that can write repository variables, then schedule:

- `SCRAPER_NAME=<name> deno task scrape` every 15 minutes
- `deno task registry` once a day, from a separate clone so the two never share a working tree
