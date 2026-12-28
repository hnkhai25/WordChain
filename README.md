# Vua Tiếng Việt (WordChain)

A small Vietnamese word game that runs locally in your browser. You get two letters, and players take turns naming a two-syllable Vietnamese word whose syllables start with those letters. For example, `C – H` accepts *cá heo* (dolphin) and *cơ hội* (opportunity). There is no time limit: if you run out of words, you're out.

The game interface is in Vietnamese.

## Getting started

You need Python 3. There is nothing else to install.

- **Windows:** double-click `play.bat`.
- **Any system:** run `python server.py`.

Your browser opens http://localhost:8000. Press `Ctrl+C` in the terminal to stop the server. If port 8000 is taken, pick another one: `python server.py 8001`.

## Game modes

- **Against the computer:** the computer knows up to 6 words on Easy, 15 on Medium, and the whole dictionary on Hard.
- **With friends:** 2 to 6 players take turns on the same computer. The last player left wins.

You can type the two letters yourself or let the game suggest a pair. At the end, the game lists the dictionary words nobody used.

## Rules

- A word must have exactly two syllables and can be used only once per game.
- Diacritics are required: *cơ hội* counts, *co hoi* does not.
- Tone marks are ignored when matching the starting letters, but D/Đ, A/Ă/Â, E/Ê, O/Ô/Ơ and U/Ư are different letters. *Ăn uống* starts with Ă and U.
- Spelling variants such as *hoà/hòa* and *kỹ/kĩ* count as the same word.
- An invalid word costs nothing. Just try again.

## How words are checked

1. **Dictionary:** about 48,000 two-syllable words, stored locally. Proper names are not included.
2. **Classifier rule:** a classifier or unit followed by a one-syllable noun is accepted, such as *con hổ* (tiger) or *khúc vải* (piece of cloth). The rule checks the pattern, not the meaning, so some nonsense gets through.
3. **Wikipedia:** for anything else, the game searches Vietnamese Wikipedia. If the two syllables appear side by side in an article, the word counts automatically. This check does not understand meaning either, so phrases like *của tôi* (mine) also pass.
4. **Players:** if Wikipedia has no match or cannot be reached, you can still accept the word with the "Vẫn tính từ này" (count it anyway) button.

Words accepted in steps 3 and 4 are saved to `web/custom-words.txt`. To undo one, delete its line and reload the page.

Only step 3 needs an internet connection, and it sends the word being checked to Wikipedia. The game still works offline without it.

## Playing from another device

Run `play-lan.bat` or `python server.py --lan`, then open the address it prints on a device in the same network. Your firewall may block the connection.

Each browser runs its own separate game, so players on different devices cannot join the same one. There is no password, so use this only on a network you trust.

## Project files

| Path | Purpose |
|---|---|
| `server.py` | Local web server; also saves accepted words |
| `web/logic.js` | Game rules |
| `web/app.js` | User interface |
| `web/wiki.js` | Wikipedia lookup |
| `web/dictionary.txt` | Main word list; `*` marks common words |
| `web/custom-words.txt` | Words you have added |
| `web/classifiers.txt`, `web/nouns.txt` | Word lists for the classifier rule |
| `tools/build_words.py` | Downloads the sources and rebuilds `dictionary.txt` and `nouns.txt` |

## Tests

With a recent version of Node.js (tested on version 22):

```
node --test
```

## Word list sources

- `dictionary.txt`: [undertheseanlp/dictionary](https://github.com/undertheseanlp/dictionary) (GPL-3.0) and [duyet/vietnamese-wordlist](https://github.com/duyet/vietnamese-wordlist) (GPL-2.0)
- `nouns.txt`: [winstonleedev/tudien](https://github.com/winstonleedev/tudien), which does not state a license

Check these terms before redistributing the word lists.
