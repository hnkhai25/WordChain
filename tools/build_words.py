"""Tạo web/dictionary.txt và web/nouns.txt từ các từ điển mã nguồn mở. Chỉ cần chạy lại khi muốn cập nhật."""
import json
import unicodedata
from pathlib import Path
from urllib.request import urlopen

UTS = "https://raw.githubusercontent.com/undertheseanlp/dictionary/master/dictionary/words.txt"
WORDLIST = "https://raw.githubusercontent.com/duyet/vietnamese-wordlist/master/"
NOUNS = "https://raw.githubusercontent.com/winstonleedev/tudien/master/danhtu.txt"
WEB = Path(__file__).parent.parent / "web"


def lines(url):
    with urlopen(url) as r:
        return r.read().decode("utf-8").splitlines()


def clean(text):
    return " ".join(unicodedata.normalize("NFC", text).split())


def valid(word):
    # Đúng 2 tiếng, viết thường (bỏ tên riêng), không có gạch nối hay ký hiệu
    parts = word.split()
    return len(parts) == 2 and word == word.lower() and all(p.isalpha() for p in parts)


uts = {clean(d["text"]): set(d["source"]) for d in map(json.loads, lines(UTS))}
small = {clean(w) for w in lines(WORDLIST + "Viet22K.txt")}
medium = {clean(w) for w in lines(WORDLIST + "Viet39K.txt")}

# Thông dụng = có trong danh sách 22K và trong cả 3 từ điển
common = {w for w in small if len(uts.get(w, ())) == 3}
words = sorted(w for w in uts.keys() | small | medium if valid(w))
# Từ thông dụng đứng trước, để khi trùng biến thể chính tả thì giữ bản thông dụng
words.sort(key=lambda w: w not in common)

header = [
    "# Nguồn: github.com/undertheseanlp/dictionary (GPL-3.0), github.com/duyet/vietnamese-wordlist (GPL-2.0)",
    "# Tạo bởi tools/build_words.py. Từ có dấu * là từ thông dụng.",
]
body = [("*" if w in common else "") + w for w in words]
(WEB / "dictionary.txt").write_text("\n".join(header + body) + "\n", encoding="utf-8", newline="\n")

# Danh từ một tiếng, chỉ giữ từ có trong cả 3 từ điển để bỏ bớt từ quá lạ
nouns = sorted({w for w in map(clean, lines(NOUNS)) if w.isalpha() and w == w.lower() and len(uts.get(w, ())) == 3})
header = ["# Danh từ một tiếng. Nguồn: github.com/winstonleedev/tudien. Tạo bởi tools/build_words.py."]
(WEB / "nouns.txt").write_text("\n".join(header + nouns) + "\n", encoding="utf-8", newline="\n")
print(f"{len(nouns)} nouns")
print(f"{len(words)} words, {sum(w in common for w in words)} common")
