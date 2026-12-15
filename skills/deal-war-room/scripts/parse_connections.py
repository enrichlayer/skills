#!/usr/bin/env python3
"""Parse a LinkedIn Connections.csv export and match it against deal stakeholders.

Stdlib only. Usage:
    python3 parse_connections.py Connections.csv                       # print normalized JSON records
    python3 parse_connections.py Connections.csv --stakeholders s.json # print matches

LinkedIn exports usually begin with a short "Notes:" preamble before the real header row;
the parser scans for the header line ("First Name", "Last Name", ...) so both that layout and
plain header-on-line-1 CSVs work.
"""
import argparse
import csv
import io
import json
import re
import sys
import unicodedata

HEADER_ALIASES = {
    "first name": "first_name",
    "last name": "last_name",
    "company": "company",
    "position": "position",
    "connected on": "connected_on",
    "url": "profile_url",
    "profile url": "profile_url",
}

COMPANY_SUFFIXES = {"inc", "llc", "ltd", "limited", "corp", "corporation", "co", "gmbh", "plc", "sa", "bv", "ag", "pte"}


def normalize_text(value):
    """Lowercase, strip accents and punctuation, collapse whitespace."""
    if not value:
        return ""
    text = unicodedata.normalize("NFKD", str(value))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"[^a-z0-9 ]+", " ", text.lower())
    return " ".join(text.split())


def normalize_company(value):
    tokens = [t for t in normalize_text(value).split() if t not in COMPANY_SUFFIXES]
    return " ".join(tokens)


def _find_header_index(lines):
    for idx, line in enumerate(lines):
        low = line.lower()
        if "first name" in low and "last name" in low:
            return idx
    return None


def parse_connections_text(text):
    """Return a list of normalized connection records from raw CSV text."""
    text = text.lstrip("﻿")
    lines = text.splitlines()
    header_idx = _find_header_index(lines)
    if header_idx is None:
        raise ValueError("No 'First Name,Last Name' header row found in connections CSV")
    reader = csv.reader(io.StringIO("\n".join(lines[header_idx:])))
    header = next(reader)
    keys = [HEADER_ALIASES.get(h.strip().lower()) for h in header]
    records = []
    for row in reader:
        if not any(cell.strip() for cell in row):
            continue
        rec = {k: "" for k in ("first_name", "last_name", "company", "position", "connected_on", "profile_url")}
        for key, cell in zip(keys, row):
            if key:
                rec[key] = cell.strip()
        rec["full_name"] = " ".join(p for p in (rec["first_name"], rec["last_name"]) if p)
        records.append({
            "first_name": rec["first_name"],
            "last_name": rec["last_name"],
            "full_name": rec["full_name"],
            "company": rec["company"],
            "position": rec["position"],
            "connected_on": rec["connected_on"],
            "profile_url": rec["profile_url"],
        })
    return records


def parse_connections_file(path):
    with open(path, encoding="utf-8-sig", newline="") as handle:
        return parse_connections_text(handle.read())


def _role_overlap(a, b):
    ta, tb = set(normalize_text(a).split()), set(normalize_text(b).split())
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def match_stakeholders(connections, stakeholders, role_threshold=0.5):
    """Match stakeholders ({full_name, company, title, profile_url}) to connections.

    Match order: exact profile URL, normalized full name, then same company + role overlap.
    Returns a list of {stakeholder, connection, match_type}.
    """
    matches = []
    by_url = {c["profile_url"].rstrip("/").lower(): c for c in connections if c.get("profile_url")}
    by_name = {}
    for c in connections:
        by_name.setdefault(normalize_text(c["full_name"]), []).append(c)
    for s in stakeholders:
        url = (s.get("profile_url") or "").rstrip("/").lower()
        name = normalize_text(s.get("full_name"))
        company = normalize_company(s.get("company"))
        if url and url in by_url:
            matches.append({"stakeholder": s, "connection": by_url[url], "match_type": "profile_url"})
            continue
        name_hits = by_name.get(name, []) if name else []
        if name_hits:
            same_co = [c for c in name_hits if company and normalize_company(c["company"]) == company]
            matches.append({"stakeholder": s, "connection": (same_co or name_hits)[0], "match_type": "name"})
            continue
        if company:
            for c in connections:
                if normalize_company(c["company"]) == company and _role_overlap(c["position"], s.get("title")) >= role_threshold:
                    matches.append({"stakeholder": s, "connection": c, "match_type": "company_role"})
                    break
    return matches


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("csv_path")
    parser.add_argument("--stakeholders", help="JSON file with a list of stakeholder objects")
    args = parser.parse_args(argv)
    connections = parse_connections_file(args.csv_path)
    if args.stakeholders:
        with open(args.stakeholders, encoding="utf-8") as handle:
            stakeholders = json.load(handle)
        json.dump(match_stakeholders(connections, stakeholders), sys.stdout, indent=2)
    else:
        json.dump(connections, sys.stdout, indent=2)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
