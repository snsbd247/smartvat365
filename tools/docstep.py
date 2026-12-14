"""Record one finished step in the docs.

usage (from the project folder):
    python tools/docstep.py VERSION "changelog body" "Phase N - Title" "history body" [notes.json]

Adds a CHANGELOG version and a development_history phase (dated today), optionally adds table notes
(a JSON object {table: note}) to the schema generator, then regenerates doc/database_schema.md from the
local MySQL database (XAMPP, database smartvat365).
"""
import datetime, json, os, subprocess, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ver, chg, title, hist = sys.argv[1:5]
today = datetime.date.today().isoformat()

p = os.path.join(root, 'doc', 'CHANGELOG.md'); s = open(p, encoding='utf-8').read()
i = s.index('## [')
s = s[:i] + f"## [{ver}] - {today}\n### Added\n{chg}\n\n" + s[i:]
open(p, 'w', encoding='utf-8', newline='\n').write(s)

p = os.path.join(root, 'doc', 'development_history.md'); s = open(p, encoding='utf-8').read()
a = '## Test approach'; assert a in s
s = s.replace(a, f"## {title} ({today})\n{hist}\n\n" + a, 1)
open(p, 'w', encoding='utf-8', newline='\n').write(s)

gen = os.path.join(root, 'tools', 'gen_schema.py')
if len(sys.argv) > 5:
    notes = json.loads(open(sys.argv[5], encoding='utf-8').read())
    g = open(gen, encoding='utf-8').read()
    a = " 'return_applications':"
    g = g.replace(a, ''.join(f" {k!r}:{v!r},\n" for k, v in notes.items()) + a, 1)
    open(gen, 'w', encoding='utf-8', newline='\n').write(g)
subprocess.run([sys.executable, gen, root], check=True)
