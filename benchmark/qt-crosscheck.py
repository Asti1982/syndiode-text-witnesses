"""Optional local check. The separate QT distribution is never copied into this repository.
Usage: python3 -I -B benchmark/qt-crosscheck.py /trusted/path/to/qt_belegcheck.py
"""
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import re
import sys
import unicodedata


HERE = Path(__file__).resolve().parent


def read_rows():
    witnesses = {}
    for p in (HERE.parent / "sources").glob("*.md"):
        text = p.read_text(encoding="utf-8")
        siglum = re.search(r"^Siglum: ([A-Z])$", text, re.M)[1]
        lines = re.findall(r"^(\d\d) \| (.*)$", text.split("## Lines\n")[1].split("## Context\n")[0], re.M)
        witnesses[siglum] = dict(lines)
    return witnesses


def main():
    if len(sys.argv) != 2 or Path(sys.argv[1]).name != "qt_belegcheck.py":
        raise SystemExit("Pass your own trusted QT 57 qt_belegcheck.py path.")
    spec = spec_from_file_location("checkqt", Path(sys.argv[1]).resolve())
    qt = module_from_spec(spec)
    spec.loader.exec_module(qt)
    cases = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
    docs = read_rows()
    task = []
    for case in cases:
        for siglum in sorted(docs):
            pos = case["line"]
            task.append(dict(id=case["id"]+"_"+siglum,
                             zitat=unicodedata.normalize("NFC",case["quote"]),
                             auszug=unicodedata.normalize("NFC",docs[siglum][pos]),
                             fundstelle=siglum+"."+pos))
    one, two = qt.loesen(task), qt.gegenpruefen(task)
    if one != two or len(one) != len(task):
        raise SystemExit("QT methods diverged")
    print(json.dumps({row["id"]:row["code"] for row in one},indent=2,sort_keys=True))


if __name__ == "__main__":
    main()
