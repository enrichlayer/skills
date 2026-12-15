"""Unit tests for parse_connections.py and build_war_room.py (stdlib unittest)."""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import build_war_room  # noqa: E402
import parse_connections  # noqa: E402

LINKEDIN_EXPORT = (
    "Notes:\n"
    "\"When exporting your connection data, you may notice that some of the email addresses are missing.\"\n"
    "\n"
    "First Name,Last Name,URL,Email Address,Company,Position,Connected On\n"
    "Renée,Okafor,https://www.linkedin.com/in/renee-okafor,,Northwind Labs Inc.,VP Engineering,03 Feb 2024\n"
    "Tomas,Lindqvist,https://www.linkedin.com/in/tlindqvist,,Globex,Head of Procurement,11 Jul 2023\n"
)

PLAIN_EXPORT = (
    "First Name,Last Name,Company,Position,Connected On\n"
    "Ana,Silva,Initech,CFO,01 Jan 2022\n"
    ",,,,\n"
)


class ParseConnectionsTest(unittest.TestCase):
    def test_parses_linkedin_preamble(self):
        records = parse_connections.parse_connections_text(LINKEDIN_EXPORT)
        self.assertEqual(len(records), 2)
        first = records[0]
        self.assertEqual(first["full_name"], "Renée Okafor")
        self.assertEqual(first["company"], "Northwind Labs Inc.")
        self.assertEqual(first["profile_url"], "https://www.linkedin.com/in/renee-okafor")
        self.assertEqual(set(first), {"first_name", "last_name", "full_name", "company", "position", "connected_on", "profile_url"})

    def test_parses_plain_header_and_skips_blank_rows(self):
        records = parse_connections.parse_connections_text(PLAIN_EXPORT)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["position"], "CFO")
        self.assertEqual(records[0]["profile_url"], "")

    def test_missing_header_raises(self):
        with self.assertRaises(ValueError):
            parse_connections.parse_connections_text("foo,bar\n1,2\n")

    def test_match_by_name_accent_insensitive(self):
        records = parse_connections.parse_connections_text(LINKEDIN_EXPORT)
        matches = parse_connections.match_stakeholders(records, [{"full_name": "Renee Okafor", "company": "Northwind Labs"}])
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["match_type"], "name")

    def test_match_by_company_and_role(self):
        records = parse_connections.parse_connections_text(LINKEDIN_EXPORT)
        matches = parse_connections.match_stakeholders(
            records, [{"full_name": "Someone Else", "company": "Globex LLC", "title": "Head of Procurement"}])
        self.assertEqual(matches[0]["match_type"], "company_colleague")
        self.assertEqual(matches[0]["connection"]["last_name"], "Lindqvist")

    def test_same_name_at_different_company_is_not_a_confirmed_connection(self):
        csv_text = "First Name,Last Name,Company,Position\nJohn,Smith,Globex,CFO\n"
        records = parse_connections.parse_connections_text(csv_text)
        matches = parse_connections.match_stakeholders(records, [{"full_name": "John Smith", "company": "Initech"}])
        self.assertNotIn("name", [m["match_type"] for m in matches])
        self.assertEqual([m["match_type"] for m in matches], ["name_only_unverified"])

    def test_preamble_mentioning_header_words_is_not_a_header(self):
        csv_text = (
            "Notes:\n"
            "\"Each row lists first name, last name, company and position of a connection.\"\n"
            "\n"
            "First Name,Last Name,URL,Company,Position\n"
            "Ana,Silva,https://www.linkedin.com/in/ana-silva,Initech,CFO\n"
        )
        records = parse_connections.parse_connections_text(csv_text)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["full_name"], "Ana Silva")
        self.assertEqual(records[0]["company"], "Initech")

    def test_quoted_cell_with_line_separator_stays_intact(self):
        csv_text = (
            "First Name,Last Name,Company,Position\n"
            "Ana,Silva,Initech,\"CFO\u2028Board Advisor\"\n"
            "Ben,Ode,Globex,CTO\n"
        )
        records = parse_connections.parse_connections_text(csv_text)
        self.assertEqual(len(records), 2)
        self.assertEqual(records[0]["position"], "CFO\u2028Board Advisor")
        self.assertEqual(records[1]["full_name"], "Ben Ode")

    def test_no_match(self):
        records = parse_connections.parse_connections_text(LINKEDIN_EXPORT)
        self.assertEqual(parse_connections.match_stakeholders(records, [{"full_name": "Nobody", "company": "Umbrella"}]), [])

    def test_file_roundtrip(self):
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8") as handle:
            handle.write("﻿" + PLAIN_EXPORT)
            path = handle.name
        try:
            self.assertEqual(parse_connections.parse_connections_file(path)[0]["full_name"], "Ana Silva")
        finally:
            os.unlink(path)

    def test_account_company_fallback_enables_company_colleague(self):
        records = parse_connections.parse_connections_text(LINKEDIN_EXPORT)
        stakeholder = [{"full_name": "Someone Else", "title": "Head of Procurement"}]
        self.assertEqual(parse_connections.match_stakeholders(records, stakeholder), [])
        matches = parse_connections.match_stakeholders(records, stakeholder, account_company="Globex LLC")
        self.assertEqual([m["match_type"] for m in matches], ["company_colleague"])
        self.assertEqual(matches[0]["connection"]["last_name"], "Lindqvist")

    def test_stakeholder_company_overrides_account_company(self):
        records = parse_connections.parse_connections_text(LINKEDIN_EXPORT)
        matches = parse_connections.match_stakeholders(
            records, [{"full_name": "Someone Else", "company": "Initech", "title": "Head of Procurement"}],
            account_company="Globex")
        self.assertEqual(matches, [])

    def test_cli_company_flag_applies_account_company(self):
        with tempfile.TemporaryDirectory() as tmp:
            csv_path, stakeholders_path = os.path.join(tmp, "c.csv"), os.path.join(tmp, "s.json")
            with open(csv_path, "w", encoding="utf-8") as handle:
                handle.write(LINKEDIN_EXPORT)
            with open(stakeholders_path, "w", encoding="utf-8") as handle:
                json.dump([{"full_name": "Someone Else", "title": "Head of Procurement"}], handle)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(parse_connections.main([csv_path, "--stakeholders", stakeholders_path, "--company", "Globex"]), 0)
            self.assertEqual([m["match_type"] for m in json.loads(out.getvalue())], ["company_colleague"])


SAMPLE_PAYLOAD = {
    "generated_at": "2026-12-15",
    "accounts": [
        {
            "name": "Northwind Labs", "domain": "northwind.example", "as_of": "2026-12-15",
            "overview": {"industry": "Software", "employee_count": 420, "growth_6m_pct": 8.2, "funding_total_usd": 52000000},
            "stakeholders": [{"full_name": "Renée Okafor", "title": "VP Engineering", "role": "Champion",
                              "profile_url": "https://www.linkedin.com/in/renee-okafor", "email_status": "pending"}],
            "relationships": [{"from": "Renée Okafor", "to": "CTO", "type": "reports_to"}],
            "signals": [{"date": "2026-11-02", "type": "hiring", "detail": "12 open data roles", "source": "job count"}],
            "plays": [{"title": "Exec intro", "owner": "AE", "priority": "high", "steps": ["Warm intro via Tomas"]}],
        },
        {"name": "Globex <script>", "domain": "globex.example"},
    ],
}


class BuildWarRoomTest(unittest.TestCase):
    def test_contains_all_tabs_and_accounts(self):
        out = build_war_room.build_html(SAMPLE_PAYLOAD)
        for tab in build_war_room.TABS:
            self.assertIn('data-tab="%s"' % tab, out)
        self.assertIn('id="account-select"', out)
        self.assertEqual(out.count('class="account'), 2)
        self.assertIn("pending (async)", out)
        self.assertIn("+8.2%", out)
        self.assertIn("$52,000,000", out)

    def test_escapes_html_and_has_no_external_assets(self):
        out = build_war_room.build_html(SAMPLE_PAYLOAD)
        self.assertNotIn("Globex <script>", out)
        self.assertIn("Globex &lt;script&gt;", out)
        self.assertNotIn("<script src", out)
        self.assertNotIn("<link", out)
        self.assertIn("#19F9D8", out)

    def test_empty_sections_render_placeholders(self):
        out = build_war_room.build_html({"accounts": [{"name": "Solo"}]})
        self.assertIn("No stakeholders captured yet.", out)
        self.assertIn("No dated signals found.", out)

    def test_non_numeric_and_scientific_values_render_safely(self):
        self.assertEqual(build_war_room.fmt_pct("n/a"), "&mdash;")
        self.assertEqual(build_war_room.fmt_usd("n/a"), "&mdash;")
        self.assertEqual(build_war_room.fmt_usd("1.5e6"), "$1,500,000")
        self.assertEqual(build_war_room.fmt_usd("$2,000"), "$2,000")
        self.assertEqual(build_war_room.fmt_pct("12.5%"), "+12.5%")

    def test_string_steps_render_as_single_step(self):
        payload = {"accounts": [{"name": "Solo", "overview": {"growth_6m_pct": "n/a", "funding_total_usd": "1.5e6"},
                                 "plays": [{"title": "Intro", "steps": "Call the champion"}]}]}
        out = build_war_room.build_html(payload)
        self.assertIn("<li>Call the champion</li>", out)
        self.assertNotIn("<li>C</li>", out)
        self.assertIn("$1,500,000", out)

    def test_requires_accounts(self):
        with self.assertRaises(ValueError):
            build_war_room.build_html({"accounts": []})

    def test_cli_writes_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            src, dst = os.path.join(tmp, "in.json"), os.path.join(tmp, "out.html")
            with open(src, "w", encoding="utf-8") as handle:
                json.dump(SAMPLE_PAYLOAD, handle)
            self.assertEqual(build_war_room.main([src, dst]), 0)
            with open(dst, encoding="utf-8") as handle:
                self.assertTrue(handle.read().startswith("<!DOCTYPE html>"))

    def test_growth_label_defaults_to_six_months(self):
        acct = {"name": "A", "as_of": "2026-12-15", "overview": {"growth_6m_pct": 8.2}}
        self.assertEqual(build_war_room.growth_window_label(acct), "6m growth")
        self.assertIn("6m growth", build_war_room.render_overview(acct))
        self.assertIn("+8.2%", build_war_room.render_overview(acct))

    def test_growth_label_six_month_snapshot(self):
        acct = {"name": "A", "as_of": "2026-12-15", "snapshot_date": "2026-06-15", "overview": {}}
        self.assertEqual(build_war_room.growth_window_label(acct), "6m growth")

    def test_growth_label_from_eighteen_month_snapshot(self):
        acct = {"name": "A", "as_of": "2026-12-01", "snapshot_date": "2025-06-01", "overview": {"growth_pct": 31.0}}
        out = build_war_room.render_overview(acct)
        self.assertIn("18m growth (since 2025-06-01)", out)
        self.assertIn("+31.0%", out)
        self.assertNotIn(">6m growth<", out)

    def test_growth_label_explicit_and_overview_snapshot(self):
        acct = {"name": "A", "as_of": "2026-12-01", "overview": {"growth_window_label": "18m growth", "snapshot_date": "2026-06-01"}}
        self.assertEqual(build_war_room.growth_window_label(acct), "18m growth")
        acct["overview"].pop("growth_window_label")
        self.assertEqual(build_war_room.growth_window_label(acct), "6m growth")
        acct["overview"]["snapshot_date"] = "not-a-date"
        self.assertEqual(build_war_room.growth_window_label(acct), "6m growth")


if __name__ == "__main__":
    unittest.main()
