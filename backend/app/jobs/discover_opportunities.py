"""Scheduler/CLI entrypoint for SUMM opportunity discovery.

Safe by default: without ``--write`` this is a dry run — it fetches the
enabled official listings, extracts candidates, and prints a JSON summary
without writing runs, candidates, or source check metadata. Discovery
never publishes opportunities; candidates wait for admin review.

Examples:
    python -m app.jobs.discover_opportunities                # dry run
    python -m app.jobs.discover_opportunities --source moe-news
    python -m app.jobs.discover_opportunities --write        # persist
    python -m app.jobs.discover_opportunities --scheduled --write

``--scheduled`` respects each source's ``frequency_hours``/``last_checked_at``
and only checks enabled, due sources. Run that form from an Azure Container
Apps Job (see docs/OPPORTUNITY_DISCOVERY.md). Persisting requires the
Supabase repository configuration; a dry run also works against the seeded
in-memory sources for local checks.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys

from app.core.config import get_settings
from app.services.discovery import (
    DiscoveryError,
    DiscoveryFetcher,
    get_discovery_store,
    run_discovery,
)


async def run(args: argparse.Namespace) -> int:
    settings = get_settings()
    settings.validate()
    if args.no_gemini:
        settings.discovery_gemini_enabled = False
    store = get_discovery_store(settings)
    if args.write and store.backend_name == "memory":
        print(json.dumps({
            "ok": False,
            "error": (
                "--write requires REPOSITORY_BACKEND=supabase with "
                "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY configured; "
                "refusing to persist into the in-memory store."
            ),
        }, ensure_ascii=False))
        return 2
    try:
        summary = await run_discovery(
            settings=settings,
            store=store,
            fetcher=DiscoveryFetcher(settings),
            trigger_type="scheduled" if args.scheduled else "cli",
            dry_run=not args.write,
            source_slugs=args.source or None,
            max_sources=args.max_sources,
            max_pages=args.max_pages,
        )
    except DiscoveryError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        return 2
    print(json.dumps(
        {"ok": summary.status != "failed", **summary.to_dict()},
        ensure_ascii=False,
    ))
    return 1 if summary.status == "failed" else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--write", action="store_true",
        help="Persist run + candidates to Supabase (default: dry run).",
    )
    parser.add_argument(
        "--scheduled", action="store_true",
        help="Only enabled sources whose frequency interval has elapsed.",
    )
    parser.add_argument(
        "--source", action="append", metavar="SLUG",
        help="Limit to this source slug (repeatable). Named sources are "
             "checked even if disabled, for admin testing.",
    )
    parser.add_argument("--max-sources", type=int, default=None)
    parser.add_argument("--max-pages", type=int, default=None)
    parser.add_argument(
        "--no-gemini", action="store_true",
        help="Disable optional Gemini enrichment for this run.",
    )
    args = parser.parse_args()
    return asyncio.run(run(args))


if __name__ == "__main__":
    sys.exit(main())
