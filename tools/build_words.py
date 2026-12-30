"""Build web/dictionary.txt from open source dictionaries. Only needed to update it."""
import json
import unicodedata
from pathlib import Path
from urllib.request import urlopen

UTS = "https://raw.githubusercontent.com/undertheseanlp/dictionary/master/dictionary/words.txt"
WORDLIST = "https://raw.githubusercontent.com/duyet/vietnamese-wordlist/master/"
WEB = Path(__file__).parent.parent / "web"


def lines(url):
    with urlopen(url) as r:
        return r.read().decode("utf-8").splitlines()


def clean(text):
    return " ".join(unicodedata.normalize("NFC", text).split())


def valid(word):
    # Exactly 2 syllables, lowercase (drops proper names), no hyphens or symbols
    parts = word.split()
    return len(parts) == 2 and word == word.lower() and all(p.isalpha() for p in parts)


uts = {clean(d["text"]): set(d["source"]) for d in map(json.loads, lines(UTS))}
small = {clean(w) for w in lines(WORDLIST + "Viet22K.txt")}
medium = {clean(w) for w in lines(WORDLIST + "Viet39K.txt")}

# Common = in the 22K list and in all 3 dictionaries
common = {w for w in small if len(uts.get(w, ())) == 3}
# Known misspellings stay out ("wrong = right" per line)
misspelled = {line.split("=")[0].strip() for line in (WEB / "misspelled.txt").read_text(encoding="utf-8").splitlines()
              if "=" in line}
words = sorted(w for w in uts.keys() | small | medium if valid(w) and w not in misspelled)
# Common words go first, so the common form wins between spelling variants
words.sort(key=lambda w: w not in common)

header = [
    "# Nguồn: github.com/undertheseanlp/dictionary (GPL-3.0), github.com/duyet/vietnamese-wordlist (GPL-2.0)",
    "# Tạo bởi tools/build_words.py. Từ có dấu * là từ thông dụng.",
]
body = [("*" if w in common else "") + w for w in words]
(WEB / "dictionary.txt").write_text("\n".join(header + body) + "\n", encoding="utf-8", newline="\n")

print(f"{len(words)} words, {sum(w in common for w in words)} common")
