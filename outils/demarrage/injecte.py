# python3 injecte.py forge.json index.html : remplace les tableaux LF (lettres) et CH (maillons) du démarrage « Gothique »
import sys, json, re
d = json.load(open(sys.argv[1])); p = sys.argv[2]; s = open(p, encoding="utf-8").read()
lf = "const LF = [" + ",".join("[%s,%s,%s,%s,%s,\"%s\",\"%s\"]" % (a, b, c, e, json.dumps(r, separators=(",", ":")), u, m) for a, b, c, e, r, u, m in d["L"]) + "]"
ch = "const CH = [" + ",".join("[%d,\"%s\"]" % (x, u) for x, u in d["ch"]) + "];"
n1 = len(re.findall(r"const LF = \[\[.*?\]\](?=, MW = )", s)); n2 = len(re.findall(r"const CH = \[\[.*?\]\];", s)); assert n1 == 1 and n2 == 1, (n1, n2)
s = re.sub(r"const LF = \[\[.*?\]\](?=, MW = )", lambda m: lf, s); s = re.sub(r"const CH = \[\[.*?\]\];", lambda m: ch, s)
open(p, "w", encoding="utf-8").write(s); print("ok", len(lf), len(ch))
