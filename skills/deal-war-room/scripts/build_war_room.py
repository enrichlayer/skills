#!/usr/bin/env python3
"""Render a self-contained Deal War Room HTML workspace from a JSON payload.

Stdlib only, zero external assets. Usage:
    python3 scripts/build_war_room.py input.json output.html

Input shape (all keys optional except accounts[].name):
{
  "generated_at": "2026-12-15",
  "accounts": [{
    "name": "Acme Robotics", "domain": "acme.example", "as_of": "2026-12-15",
    "overview": {"industry": "...", "hq": "...", "employee_count": 420,
                 "growth_6m_pct": 8.2, "growth_12m_pct": 15.0, "funding_total_usd": 52000000,
                 "growth_pct": 8.2, "growth_window_label": "6m growth", "snapshot_date": "2026-06-15",
                 "summary": "..."},
    "snapshot_date": "2026-06-15",
    "stakeholders": [{"full_name": "...", "title": "...", "role": "Champion",
                      "profile_url": "...", "work_email": "...", "email_status": "found|pending|not_found",
                      "connection": "Jane Doe (1st-degree)", "source_date": "2026-12-15"}],
    "relationships": [{"from": "...", "to": "...", "type": "reports_to|connected|former_colleague", "note": "..."}],
    "signals": [{"date": "2026-12-01", "type": "hiring", "detail": "...", "source": "enrichlayer_company_enrich"}],
    "plays": [{"title": "...", "owner": "...", "steps": ["..."], "priority": "high"}]
  }]
}
"""
import datetime
import html
import math
import json
import sys

TABS = ["Overview", "Stakeholders", "Relationship Map", "Signals", "Plays"]

CSS = """
:root{--bg:#1E1E1E;--panel:#262626;--text:#F2F2F2;--muted:#A8A8A8;--accent:#19F9D8;--line:#3A3A3A}
@media (prefers-color-scheme: light){:root{--bg:#FAFAFA;--panel:#FFFFFF;--text:#1E1E1E;--muted:#555;--accent:#0A9E89;--line:#DDD}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--text)}
header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:16px 24px;border-bottom:2px solid var(--accent)}
header h1{margin:0;font-size:1.3rem}header h1 span{color:var(--accent)}
select{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:6px 10px}
nav{display:flex;flex-wrap:wrap;gap:4px;padding:8px 24px;border-bottom:1px solid var(--line)}
nav button{background:none;border:none;color:var(--muted);padding:8px 14px;cursor:pointer;border-radius:6px;font-size:.95rem}
nav button.active{color:var(--bg);background:var(--accent);font-weight:600}
main{padding:20px 24px;max-width:1200px;margin:0 auto}
.tab{display:none}.tab.active{display:block}.account{display:none}.account.active{display:block}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:14px}
.card .k{color:var(--muted);font-size:.8rem;text-transform:uppercase}.card .v{font-size:1.25rem;margin-top:4px}
table{width:100%;border-collapse:collapse;background:var(--panel);border-radius:8px;overflow:hidden}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top;font-size:.9rem}
th{color:var(--accent);font-weight:600}a{color:var(--accent)}
.empty{color:var(--muted);font-style:italic}.foot{color:var(--muted);font-size:.8rem;padding:16px 24px}
@media (max-width:640px){th,td{font-size:.8rem;padding:6px}}
"""

JS = """
(function(){
  function show(tab){
    document.querySelectorAll('nav button').forEach(function(b){b.classList.toggle('active', b.dataset.tab===tab);});
    document.querySelectorAll('.tab').forEach(function(t){t.classList.toggle('active', t.dataset.tab===tab);});
  }
  document.querySelectorAll('nav button').forEach(function(b){b.addEventListener('click', function(){show(b.dataset.tab);});});
  var sel=document.getElementById('account-select');
  if(sel){sel.addEventListener('change', function(){
    document.querySelectorAll('.account').forEach(function(a){a.classList.toggle('active', a.dataset.account===sel.value);});
  });}
})();
"""


def esc(value):
    if value is None or value == "":
        return "&mdash;"
    return html.escape(str(value))


def slug(text, idx):
    return "acct-%d" % idx


def link(url, label=None):
    if not url:
        return esc(label) if label else "&mdash;"
    safe = html.escape(str(url), quote=True)
    if not safe.lower().startswith(("http://", "https://")):
        return esc(label or url)
    return '<a href="%s" target="_blank" rel="noopener">%s</a>' % (safe, esc(label or url))


def table(headers, rows, empty_msg):
    if not rows:
        return '<p class="empty">%s</p>' % html.escape(empty_msg)
    head = "".join("<th>%s</th>" % html.escape(h) for h in headers)
    body = "".join("<tr>%s</tr>" % "".join("<td>%s</td>" % c for c in row) for row in rows)
    return "<table><thead><tr>%s</tr></thead><tbody>%s</tbody></table>" % (head, body)


def to_number(value):
    """Parse ints, floats, and strings like "1,200", "$1.5e6", or "12.5%"; None if not numeric."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = float(value)
    else:
        text = str(value).strip().replace(",", "").replace("$", "").replace("%", "")
        try:
            num = float(text)
        except ValueError:
            return None
    return num if math.isfinite(num) else None


def fmt_pct(value):
    num = to_number(value)
    return "&mdash;" if num is None else "%+.1f%%" % num


def fmt_usd(value):
    num = to_number(value)
    return "&mdash;" if num is None else "$%s" % format(int(round(num)), ",")


def parse_iso_date(value):
    """Return a date for a "YYYY-MM-DD" string (longer ISO datetimes are truncated); None otherwise."""
    try:
        return datetime.date.fromisoformat(str(value or "")[:10])
    except ValueError:
        return None


def growth_window_label(acct):
    """Label for the growth card: explicit label, else months between snapshot_date and as_of, else "6m growth"."""
    ov = acct.get("overview") or {}
    label = str(ov.get("growth_window_label") or "").strip()
    if label:
        return label
    snap_text = acct.get("snapshot_date") or ov.get("snapshot_date")
    snap = parse_iso_date(snap_text)
    as_of = parse_iso_date(acct.get("as_of"))
    if snap and as_of:
        months = max(1, round((as_of - snap).days / 30.4375))
        if months == 6:
            return "6m growth"
        return "%dm growth (since %s)" % (months, snap.isoformat())
    return "6m growth"


def render_overview(acct):
    ov = acct.get("overview") or {}
    growth_pct = ov.get("growth_pct", ov.get("growth_6m_pct"))
    cards = [
        ("Industry", esc(ov.get("industry"))),
        ("HQ", esc(ov.get("hq"))),
        ("Employees", esc(ov.get("employee_count"))),
        (esc(growth_window_label(acct)), fmt_pct(growth_pct)),
        ("12m growth", fmt_pct(ov.get("growth_12m_pct"))),
        ("Total funding", fmt_usd(ov.get("funding_total_usd"))),
    ]
    html_cards = "".join('<div class="card"><div class="k">%s</div><div class="v">%s</div></div>' % (k, v) for k, v in cards)
    summary = '<p>%s</p>' % esc(ov.get("summary")) if ov.get("summary") else ""
    return '<div class="cards">%s</div>%s' % (html_cards, summary)


def render_stakeholders(acct):
    rows = []
    for s in acct.get("stakeholders") or []:
        email = s.get("work_email") or {"pending": "pending (async)", "not_found": "not found"}.get(s.get("email_status"), "")
        rows.append([link(s.get("profile_url"), s.get("full_name")), esc(s.get("title")), esc(s.get("role")),
                     esc(email), esc(s.get("connection")), esc(s.get("source_date"))])
    return table(["Name", "Title", "Deal role", "Work email", "Warm path", "As of"], rows, "No stakeholders captured yet.")


def render_relationships(acct):
    rows = [[esc(r.get("from")), esc(r.get("type")), esc(r.get("to")), esc(r.get("note"))]
            for r in acct.get("relationships") or []]
    return table(["From", "Relationship", "To", "Note"], rows, "No relationships mapped yet.")


def render_signals(acct):
    signals = sorted(acct.get("signals") or [], key=lambda s: str(s.get("date") or ""), reverse=True)
    rows = [[esc(s.get("date")), esc(s.get("type")), esc(s.get("detail")), esc(s.get("source"))] for s in signals]
    return table(["Date", "Type", "Detail", "Source"], rows, "No dated signals found.")


def render_plays(acct):
    rows = []
    for p in acct.get("plays") or []:
        raw_steps = p.get("steps") or []
        if isinstance(raw_steps, str):
            raw_steps = [raw_steps]
        steps = "".join("<li>%s</li>" % esc(step) for step in raw_steps)
        rows.append([esc(p.get("priority")), esc(p.get("title")), esc(p.get("owner")), "<ol>%s</ol>" % steps if steps else "&mdash;"])
    return table(["Priority", "Play", "Owner", "Steps"], rows, "No plays drafted yet.")


RENDERERS = {
    "Overview": render_overview,
    "Stakeholders": render_stakeholders,
    "Relationship Map": render_relationships,
    "Signals": render_signals,
    "Plays": render_plays,
}


def build_html(payload):
    accounts = payload.get("accounts") or []
    if not accounts:
        raise ValueError("payload.accounts must contain at least one account")
    options, sections = [], []
    for idx, acct in enumerate(accounts):
        aid = slug(acct.get("name"), idx)
        options.append('<option value="%s">%s</option>' % (aid, esc(acct.get("name"))))
        tabs = []
        for t_idx, tab in enumerate(TABS):
            active = " active" if t_idx == 0 else ""
            tabs.append('<section class="tab%s" data-tab="%s"><h2>%s</h2>%s</section>'
                        % (active, html.escape(tab), html.escape(tab), RENDERERS[tab](acct)))
        header = '<p class="foot">%s &middot; %s &middot; data as of %s</p>' % (
            esc(acct.get("name")), esc(acct.get("domain")), esc(acct.get("as_of") or payload.get("generated_at")))
        sections.append('<div class="account%s" data-account="%s">%s%s</div>'
                        % (" active" if idx == 0 else "", aid, header, "".join(tabs)))
    nav = "".join('<button class="%s" data-tab="%s">%s</button>' % ("active" if i == 0 else "", html.escape(t), html.escape(t))
                  for i, t in enumerate(TABS))
    return (
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
        "<title>Deal War Room</title><style>%s</style></head><body>"
        "<header><h1>Deal <span>War Room</span></h1>"
        "<label>Account <select id=\"account-select\">%s</select></label></header>"
        "<nav>%s</nav><main>%s</main>"
        "<p class=\"foot\">Generated %s from Enrich Layer data. Every claim is stamped with its API date.</p>"
        "<script>%s</script></body></html>"
    ) % (CSS, "".join(options), nav, "".join(sections), esc(payload.get("generated_at")), JS)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 2:
        sys.stderr.write("usage: build_war_room.py input.json output.html\n")
        return 2
    with open(argv[0], encoding="utf-8") as handle:
        payload = json.load(handle)
    with open(argv[1], "w", encoding="utf-8") as handle:
        handle.write(build_html(payload))
    return 0


if __name__ == "__main__":
    sys.exit(main())
