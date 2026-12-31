# Vua Tiếng Việt (WordChain)

A small Vietnamese word game that runs locally in your browser. You get two letters, and players take turns naming a two-syllable Vietnamese word whose syllables start with those letters. For example, `C – H` accepts *cá heo* (dolphin) and *cơ hội* (opportunity). There is no time limit: if you run out of words, you're out.

The game interface is in Vietnamese.

## Getting started

You need Python 3. There is nothing else to install.

- **Windows:** double-click `play.bat`.
- **Any system:** run `python server.py`.

Your browser opens http://localhost:8025. Press `Ctrl+C` in the terminal to stop the server. If port 8025 is taken, pick another one: `python server.py 8001`.

## Two ways to play

- **Two letters (Hai chữ cái):** the game described above.
- **Word chain (Nối từ):** each word must start with the last syllable of the previous one, so *con cá* can be followed by *cá heo*. The game suggests an opening word, or you type one from the dictionary. A player who cannot continue gives up and the next player gets the same syllable. Running out of dictionary words does not end the game, since players may know words the dictionary lacks. The computer's levels have the same word limits as below, and the harder levels leave you fewer ways to continue.

Both use the same dictionary and work in every mode below.

## Game modes

- **Against the computer:** the computer knows up to 6 words on Easy, 15 on Medium, and the whole dictionary on Hard.
- **Friends on one computer:** 2 to 8 players take turns at the same keyboard. A game ends only when all but one have given up; the last player left wins.
- **Friends on different devices:** 2 to 8 players join a room and share one game, each on their own screen, with a chat box under the board that keeps the latest 40 messages and lets you reply to a particular one. When everyone is stuck, the host can open a new round with another word or letter pair, once a word has been given (in a word chain only after someone has also given up, so it takes three or more players, as giving up in a two-player game ends it): everyone plays again, the turn passes to the next player, and when the game ends a table shows how many words each player got in each round. Click your own card to send a reaction, or another player's card to throw a tomato (or an egg, a snowball, a flower, a shoe) at them.

You can type the two letters yourself or let the game suggest a pair. Suggestions come from the group you pick, based on how many dictionary words the pair has: easy (200 or more), medium (100–199) or hard (under 100). Only pairs with at least 5 common words are suggested. The group of the current pair is shown during the game. At the end, the game lists the dictionary words nobody used. When you play several games in a row, it also keeps score: one point for each game won. When the host opens a new round in the middle of a game, the player who gave the last word gets a point. The score starts again when the players or the computer's level change, when you reload a local game, or when you leave a room.

The buttons in the top right corner switch between the night scene (dark mode, the default) and the daytime scene (light mode), and mute the sounds. Your choices are remembered by the browser.

## Rules

- The order of play is drawn at random at the start of every game. Each player keeps their own color.
- A word must have exactly two syllables and can be used only once per game.
- Diacritics are required: *cơ hội* counts, *co hoi* does not.
- Tone marks are ignored when matching the starting letters, but D/Đ, A/Ă/Â, E/Ê, O/Ô/Ơ and U/Ư are different letters. *Ăn uống* starts with Ă and U.
- Spelling variants such as *hoà/hòa* and *kỹ/kĩ* count as the same word.
- An invalid word costs nothing. Just try again.

## How words are checked

1. **Dictionary:** about 50,000 two-syllable words, stored locally. Proper names are not included.
2. **Wikipedia:** for anything else, the game searches Vietnamese Wikipedia. If the two syllables appear side by side in at least 2 articles, the word counts automatically (`MIN_ARTICLES` in `web/wiki.js`). This check does not understand meaning either, so some nonsense can still pass. Common misspellings listed in `web/misspelled.txt` are refused with the correct spelling. Wikipedia is also not asked about a likely typo, which only the players can accept: a word one common mistake away from a dictionary word (s/x, ch/tr, d/gi, l/n, hỏi/ngã or a vowel mark), shown as a "did you mean" question, or a syllable that no dictionary word uses. Phrases containing a function word such as *không* (not) or *của* (of) are never accepted this way.
3. **Players:** if Wikipedia has no match or cannot be reached, you can still accept the word with the "Vẫn tính từ này" (count it anyway) button.

Words accepted in steps 2 and 3 are saved to `web/custom-words.txt`. By default only the computer running the server can save them. To undo one, delete its line and reload the page.

Only step 2 needs an internet connection, and it sends the word being checked to Wikipedia. The game still works offline without it.

## Chess (Cờ vua)

The same folder and server also have chess for two people, opened with the "Cờ vua" link on the first screen (or `chess.html`). There is no computer opponent.

- **Clock:** each side gets 3, 5, 10 (the default) or 15 minutes, or unlimited time. It runs while that side is to move, and whoever runs out loses (a draw if the other side has only its king left). In a room the host picks the time and the server's clock decides.
- **Arrows:** to work out moves, drag with the right mouse button from one square to another, or switch on "Mũi tên" and drag (also on touch screens). A right click marks a square, the same stroke again removes it, and a plain click on the board clears them all. To remove just one, switch on "Tẩy" and click it (it turns red under the pointer). Only you see your own, except on a shared computer.

- **On one computer:** the two players take turns with the mouse. "Xoay bàn" turns the board around.
- **On different devices:** create or join a room as described below. A chess room holds two people, with colors drawn at random. Chat, reactions and throwing work as in the word game. When a game ends the host can start the next one, with colors swapped. A player who leaves or closes the page during a game loses it.

All the usual rules apply, including castling, en passant and choosing the piece a pawn is promoted to. You can resign, or offer a draw that the other side accepts or turns down by moving.

"Tạm dừng" (pause) stops the clock and the pieces until either player presses "Tiếp tục". "Đi lại" takes a mistaken move back: on a shared computer at once, in a room only if the other player agrees, along with their reply if they have already made one. Time already used stays used, and nothing can be taken back once the game is over. Stalemate, too little material, a position repeated three times and 50 moves without a capture or pawn move end the game as a draw automatically. The score counts one point for a win and half a point each for a draw, and starts again when the opponent changes.

## Playing on different devices

1. On the host computer, run `play-lan.bat` or `python server.py --lan`.
2. Choose "Bạn bè khác máy" (friends on different devices), enter your name (required) and create a room.
3. Friends open the game and pick your room from the list of open rooms, or use the link shown in the room. They only need a browser. Anyone who joins during a game watches it and plays from the next round.
4. Once everyone has joined, the host picks the letters and starts the game.

Reloading the page keeps you in the room. A player who closes the page is removed after about 5 seconds and loses the current game; a player who loses the connection is removed after about 75 seconds. The room closes for everyone when the host leaves or is removed. Rooms live in memory, so stopping the server closes them.

If friends cannot open the link, the firewall on the host computer may be blocking the connection. The game has no password and does not encrypt traffic, so use this only on a network you trust.

## Hosting on a Linux server

This lets everyone on your internal network create and join rooms. The server needs Python 3.9 or later and nothing else.

From Windows, in the game folder:

```
.\deploy.bat user@server
```

This copies the game to `~/wordchain` on the server and starts it if it is not running. Then everyone opens `http://<server-address>:8000`. A running server picks up new code by itself and keeps its rooms; players only reload the page. Run `sh server.sh restart` after changing `server.sh` itself (restarting that way closes the rooms). Without `deploy.bat`, copy the folder yourself and run `sh server.sh start` (also `stop`, `restart`, `status`; output goes to `server.log`).

- **Firewall:** if the server has one enabled, allow the port: `sudo ufw allow 8000/tcp` (Ubuntu) or `sudo firewall-cmd --add-port=8000/tcp --permanent && sudo firewall-cmd --reload` (RHEL, Fedora).
- **After a reboot:** the game does not start by itself. To make it, add `@reboot sh $HOME/wordchain/server.sh start` with `crontab -e`.
- **Shared dictionary:** `server.sh` starts the game with `--shared-words`, so words accepted on any device are saved on the server for everyone. There is no password, so anyone on the network can add words. Remove the option in `server.sh` to turn this off.

## Project files

| Path | Purpose |
|---|---|
| `server.py` | Local web server; also saves accepted words |
| `rooms.py` | Rooms for games across devices |
| `server.sh`, `deploy.bat` | Run the game on a Linux server |
| `web/logic.js` | Word game rules |
| `web/app.js` | Word game user interface |
| `web/chess.html`, `web/chess-app.js`, `web/chess.css` | Chess page |
| `web/chess-logic.js` | Chess players, clock, results and score on top of the move rules |
| `web/chess-arrows.js` | Arrows and marked squares on the chess board |
| `web/chess-pieces.js` | Chess pieces, drawn in code as vector shapes |
| `web/chess-effects.js` | How the pieces move, get cut in two and fall |
| `web/vendor/chess.js` | Move rules: [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 by Jeff Hlywa, BSD 2-Clause (`chess.js.LICENSE`) |
| `web/social.js`, `web/ui.js` | Chat, reactions, room list and corner buttons shared by both games |
| `web/room.js` | Browser side of the rooms |
| `web/sound.js` | Sound effects for your turn, right and wrong answers |
| `web/scene.js` | Pixel-art winter landscape behind the game, drawn in code |
| `web/style.css`, `web/snowcap.svg` | Pixel-style panels and buttons, with snow along their top edges |
| `web/VT323-Regular.ttf` | [VT323](https://github.com/google/fonts/tree/main/ofl/vt323) pixel font, SIL Open Font License (`web/VT323-OFL.txt`) |
| `web/snow.js` | Snow that falls and piles up on every screen |
| `web/wiki.js` | Wikipedia lookup |
| `web/react.js` | Reaction and throwing animations |
| `web/emoji/` | Animated reaction icons: [Noto Emoji Animation](https://googlefonts.github.io/noto-emoji-animation/) by Google, CC BY 4.0, resized |
| `web/dictionary.txt` | Main word list; `*` marks common words |
| `web/wiktionary.txt` | Extra words from Wiktionary |
| `web/misspelled.txt` | Common misspellings the game refuses (`wrong = right`) |
| `web/vulgar.txt` | Crude words the game does not count and the computer never plays |
| `web/custom-words.txt` | Words you have added |
| `tools/build_words.py` | Downloads the sources and rebuilds `dictionary.txt` |
| `tools/build_wiktionary.js` | Downloads the Wiktionary extracts and rebuilds `wiktionary.txt` |

## Tests

With a recent version of Node.js (tested on version 22):

```
node --test
python tools/test_rooms.py
```

## Word list sources

- `dictionary.txt`: [undertheseanlp/dictionary](https://github.com/undertheseanlp/dictionary) (GPL-3.0) and [duyet/vietnamese-wordlist](https://github.com/duyet/vietnamese-wordlist) (GPL-2.0)
- `wiktionary.txt`: [Vietnamese](https://vi.wiktionary.org) and [English](https://en.wiktionary.org) Wiktionary, extracted with [wiktextract](https://kaikki.org), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: only two-syllable words missing from `dictionary.txt`, without proper names and misspellings.

Check these terms before redistributing the word lists.
