# Recovering from a publishing outage

Run scripts/collector.py NAME every 15 minutes under a dedicated account. Install it
outside the checkout. The collector saves UTC epoch seconds, HTML in pending/ and a
compressed copy in archive/. It can collect without Git or a token. Keep the legacy
archive on the primary independent of this job.

To publish, install either scripts/publish-native.sh or scripts/publish-docker.sh as
executable publish.sh next to the collector. Keep token.env private (0600, GH_TOKEN only).
The native version expects deno next to the collector, git and gh on PATH. The Docker
version uses the existing local ARM64 termoficare-scraper image on a 32-bit OS.
These scripts run outside Git. Update installed copies explicitly after review.

The publisher owns publisher/ exclusively. Its lock prevents simultaneous publishing.
It leaves recent Git locks alone and moves stale, dirty or ahead checkouts to quarantine-*
before cloning again. Inspect those directories for local changes before deleting them.
A failed push or heartbeat leaves pending files in place. To replay a saved page, decompress
the gzipped archive into a temporary file in pending/ and atomically rename it to
EPOCH.html. Never use the time of the replay as the capture time.

Starting with the 28 December 2026 recovery, data/captures/YYYY-MM/EPOCH.html holds
each changed page. The directory uses Bucharest months. Earlier sightings replace later
identical sightings. Older pages are inserted into the monthly CSVs without rolling the
live page backward. Full backfill reads legacy Git history through 8ecc960 and then the
timestamped pages. The 06:30–11:45 changes came from the independent curl archive.
The last of them matched the 12:30 publication byte for byte.

The health workflow checks SCRAPER_STATUS_* and SCRAPER_HEARTBEAT_* independently.
Two publishing failures, a 30-minute capture gap or pending backlog, or a 45-minute
heartbeat gap raise an alert on the next health run. Remove a retired collector's status
variable to disable its individual alerts. GitHub scheduling can delay notification.
Monitor disk usage and retain quarantine and raw files until reviewed.
