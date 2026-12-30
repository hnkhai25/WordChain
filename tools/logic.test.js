import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ChainGame, Game, Scoreboard, buildDictionary, buildMisspellings, candidates, followers, groupOf, hasFunctionWord, hasUnknownSyllable, initialsOf, isKnown, lookalike, nextRoundOrder,
  suggestLetters, suggestStart, syllablesOf, wordKey, wordList,
} from "../web/logic.js";
import { MIN_ARTICLES, enoughArticles, hasPhrase, isOnWiki } from "../web/wiki.js";

const read = (f) => readFileSync(new URL(`../web/${f}`, import.meta.url), "utf8");
const dict = buildDictionary(read("dictionary.txt"));
const two = [{ name: "A" }, { name: "B" }];

test("chữ cái đầu: bỏ dấu thanh, giữ chữ riêng", () => {
  assert.equal(initialsOf("Đồng Áng"), "đa");
  assert.equal(initialsOf("ăn uống"), "ău");
  assert.equal(initialsOf("ổn định"), "ôđ");
  assert.equal(initialsOf("ổn định".normalize("NFD")), "ôđ");
});

test("biến thể chính tả là một, khác dấu là khác từ", () => {
  assert.equal(wordKey("hòa bình"), wordKey("hoà bình"));
  assert.equal(wordKey("kỹ thuật"), wordKey("kĩ thuật"));
  assert.notEqual(wordKey("cơ hội"), wordKey("cơ hồi"));
  assert.notEqual(wordKey("tuy"), wordKey("tui"));
});

test("kiểm tra từ và lượt chơi", () => {
  const g = new Game(dict, "ch", two);
  assert.match(g.play("co hoi"), /Không tìm thấy/);
  assert.match(g.play("học sinh"), /bắt đầu/);
  assert.match(g.play("cá"), /2 tiếng/);
  assert.equal(g.turn, 0);
  assert.equal(g.play("  Cơ   HỘI "), null);
  assert.equal(g.turn, 1);
  assert.match(g.play("cơ hội"), /đã được dùng/);
  g.giveUp();
  assert.ok(g.over);
  assert.deepEqual(g.winners.map((p) => p.name), ["A"]);
  assert.ok(!g.missed.some((w) => w.text === "cơ hội"));
});

test("nhiều người: người bí bị bỏ lượt", () => {
  const g = new Game(dict, "ch", [...two, { name: "C" }]);
  g.giveUp();
  assert.equal(g.over, false);
  g.play("cơ hội");
  g.play("cá heo");
  assert.equal(g.current.name, "B");
});

test("từ điển hết từ vẫn chơi tiếp, chỉ thua khi chịu thua", () => {
  const d = buildDictionary("cá heo\ncơ hội");
  const g = new Game(d, "ch", [...two, { name: "C" }]);
  g.play("cá heo");
  g.play("cơ hội"); // B uses the last dictionary word
  assert.equal(g.missed.length, 0);
  assert.equal(g.over, false);
  assert.equal(g.accept("cơm hến"), null); // C knows one that is missing
  g.giveUp(); // A
  assert.equal(g.current.name, "B");
  g.giveUp();
  assert.ok(g.over);
  assert.deepEqual(g.winners.map((p) => p.name), ["C"]); // who gave the last word
});

test("máy luôn đánh từ hợp lệ, và cuối cùng cũng bí", () => {
  for (const [bot, max] of [["easy", 6], ["medium", 15], ["hard", Infinity]]) {
    const g = new Game(dict, "th", [{ name: "M", bot }, { name: "N", bot }]);
    let turns = 0;
    while (!g.over) {
      const w = g.botWord();
      if (w) assert.equal(g.play(w), null); else g.giveUp();
      assert.ok(++turns < 5000);
    }
    assert.ok(g.players.every((p) => p.score <= max && p.score > 0));
  }
});

test("đề máy ra đúng nhóm đã chọn", () => {
  for (const [group, min, max] of [["easy", 200, Infinity], ["medium", 100, 199], ["hard", 0, 99]]) {
    for (let i = 0; i < 1; i += 0.01) {
      const letters = suggestLetters(dict, group, "", () => i);
      const words = candidates(dict, letters);
      assert.ok(words.length >= min && words.length <= max, `${group} ${letters} ${words.length}`);
      assert.ok(words.filter((w) => w.common).length >= 5);
      assert.equal(groupOf(dict, letters).id, group);
    }
  }
});

test("không tự ghép từ ngoài từ điển", () => {
  for (const w of ["rổ máu", "bàn máu", "con hỗ"]) assert.ok(!isKnown(dict, w), w);
});

test("người chơi tự chấp nhận từ", () => {
  const d = buildDictionary("cá heo\ncơ hội");
  const g = new Game(d, "ch", two);
  assert.ok(g.isUnknown("cơm hến"));
  assert.ok(!g.isUnknown("ăn cơm")); // wrong first letters
  assert.equal(g.accept("cơm hến"), null);
  assert.match(g.accept("cơm hến"), /đã được dùng/);
  assert.match(g.accept("ăn cơm"), /bắt đầu/);
  assert.ok(!isKnown(d, "ăn cơm"));
  g.play("cá heo");
  assert.equal(g.over, false);
  g.play("cơ hội");
  assert.equal(g.over, false);
  assert.equal(new Game(d, "ch", two).play("cơm hến"), null);
});

test("Wikipedia: hai tiếng phải đi liền nhau", () => {
  assert.ok(hasPhrase("Kế 27: Giả ngu chứ không điên", "giả ngu"));
  assert.ok(hasPhrase("Chè bà ba • Cá viên • Cơm tấm", "cá viên"));
  assert.ok(hasPhrase("nền hòa bình", "hoà bình"));
  assert.ok(!hasPhrase("khu bán hoa quả, thịt cá", "quả thịt"));
  assert.ok(!hasPhrase("Toy-Con Bàn phím máy tính", "con bàn"));
  assert.ok(!hasPhrase("giả ngủ", "giả ngu"));
  const isWord = (w) => dict.words.has(wordKey(w));
  assert.ok(!hasPhrase("trang trí công phu sắc sảo", "phu sắc", isWord));
  assert.ok(!hasPhrase("chạm khắc công phu sắc nét", "phu sắc", isWord));
  assert.ok(!hasPhrase("chứ còn giả ngu đần như", "giả ngu", isWord)); // "ngu đần": another sentence has to show it
});

test("cụm có hư từ không được tự tính", async () => {
  for (const w of ["lông không", "của tôi", "là một", "con không"]) {
    assert.ok(hasFunctionWord(w), w);
    assert.ok(!isKnown(dict, w), w);
    assert.equal(await isOnWiki(w), false, w); // returns at once, no network call
  }
  for (const w of ["giả ngu", "ham chơi", "cá viên"]) assert.ok(!hasFunctionWord(w), w);
  assert.ok(isKnown(dict, "không khí"));
});

test("nối từ: tiếng đầu phải trùng tiếng cuối của từ trước", () => {
  const d = buildDictionary("con cá\ncá heo\nheo rừng\ncá con\ncon hòa\nhoà bình");
  const g = new ChainGame(d, "con cá", two);
  assert.equal(g.syllable, "cá");
  assert.match(g.play("heo rừng"), /bắt đầu bằng tiếng “cá”/);
  assert.match(g.play("con cá"), /bắt đầu bằng/);
  assert.equal(g.play("cá con"), null);
  assert.match(g.play("con cá"), /đã được dùng/);
  assert.equal(g.play("con hòa"), null);
  assert.equal(g.play("hoà bình"), null); // "hoà" and "hòa" are the same syllable
  assert.equal(g.over, false); // nothing in the dictionary follows "bình", still not the end
  assert.equal(g.missed.length, 0);
  g.giveUp();
  assert.ok(g.over);
  assert.deepEqual(g.winners.map((p) => p.name), ["A"]);
});

test("nối từ: từ tự chấp nhận cũng nối tiếp được", () => {
  const d = buildDictionary("con cá");
  const g = new ChainGame(d, "con cá", two);
  assert.ok(g.isUnknown("cá viên"));
  assert.ok(!g.isUnknown("viên bi"));
  assert.equal(g.accept("cá viên"), null);
  assert.equal(g.syllable, "viên");
  assert.equal(followers(d, "cá").length, 1);
});

test("nối từ: máy đánh đúng luật và chừa đường cho người chơi", () => {
  for (const [bot, max] of [["easy", 6], ["medium", 15], ["hard", Infinity]]) {
    for (let i = 0; i < 20; i++) {
      const g = new ChainGame(dict, suggestStart(dict), [{ name: "M", bot }, { name: "N", bot }]);
      let turns = 0;
      while (!g.over) {
        const w = g.botWord();
        if (w) assert.equal(g.play(w), null); else g.giveUp();
        assert.ok(++turns < 20000);
      }
      assert.ok(g.players.every((p) => p.score <= max));
    }
  }
});

test("nối từ: từ mở đầu đề xuất luôn nối được", () => {
  for (let i = 0; i < 1; i += 0.05) {
    const word = suggestStart(dict, "", () => i);
    assert.ok(isKnown(dict, word), word);
    assert.ok(followers(dict, word.split(" ")[1]).filter((w) => w.common).length >= 5, word);
  }
});

test("tỉ số: cộng dồn số ván thắng", () => {
  const score = new Scoreboard();
  const seats = [{ name: "A", color: 0 }, { name: "B", color: 1 }];
  const finish = (loser) => {
    const g = new Game(dict, "th", seats);
    g.remove(g.players[loser]);
    score.add(g);
    return g;
  };
  const g = finish(1);
  finish(1);
  finish(0);
  assert.equal(score.played, 3);
  assert.deepEqual(g.players.map((p) => score.of(p)), [2, 1]);
});

test("từ điển Wiktionary: chỉ bổ sung từ mới, không có từ viết sai", () => {
  const extra = buildDictionary(read("wiktionary.txt"));
  const misspelled = buildMisspellings(read("misspelled.txt"));
  assert.equal(misspelled.get(wordKey("kiệt suất")), "kiệt xuất");
  assert.ok(extra.words.size > 3000);
  for (const key of extra.words.keys()) assert.ok(!dict.words.has(key), key);
  for (const key of misspelled.keys()) assert.ok(!dict.words.has(key) && !extra.words.has(key), key);
  assert.ok(isKnown(extra, "há cảo"));
});

test("từ tục trong vulgar.txt không có trong từ điển khi chơi", () => {
  const banned = wordList(read("vulgar.txt"));
  const d = buildDictionary([read("dictionary.txt"), read("wiktionary.txt")], banned);
  assert.ok(banned.size > 40);
  for (const key of banned) assert.ok(!d.words.has(key), key);
  assert.ok(isKnown(d, "hiếp dâm")); // formal words stay
});

test("lượt mới: người kế tiếp đi trước, người rời phòng bị bỏ, người mới vào xếp cuối", () => {
  assert.deepEqual(nextRoundOrder([3, 1, 2], 0, new Set([1, 2, 3])), [1, 2, 3]);
  assert.deepEqual(nextRoundOrder([3, 1, 2], 2, new Set([1, 2, 3])), [3, 1, 2]);
  assert.deepEqual(nextRoundOrder([3, 1, 2], 0, new Set([2, 3, 4])), [2, 3, 4]);
});

test("đổi từ giữa ván: có người chịu thua thì người đưa ra từ cuối được điểm", () => {
  const score = new Scoreboard();
  const seats = [{ name: "A", color: 0 }, { name: "B", color: 1 }, { name: "C", color: 2 }];
  const chain = new ChainGame(dict, "con cá", seats);
  chain.giveUp();
  assert.equal(score.addRound(chain), null); // the opening word belongs to nobody
  assert.equal(score.played, 0);
  const g = new Game(buildDictionary("cá heo\ncơ hội\ncá hồi"), "ch", seats);
  g.play("cá heo");
  g.play("cơ hội");
  g.remove(g.players[0]); // leaving the room is not giving up
  assert.equal(score.addRound(g), null);
  g.giveUp(); // C
  assert.equal(score.addRound(g).name, "B");
  assert.deepEqual(g.players.map((p) => score.of(p)), [0, 1, 0]);
  assert.equal(score.played, 1);
});

test("tiếng không có trong từ điển thì không hỏi Wikipedia", () => {
  const syllables = syllablesOf([read("dictionary.txt"), read("wiktionary.txt")]);
  for (const w of ["nhiên lieu", "ngưòi ta", "học sih"]) assert.ok(hasUnknownSyllable(syllables, w), w);
  for (const w of ["nhiên liệu", "há cảo", "giả ngu", "ham chơi", "hoà bình"]) assert.ok(!hasUnknownSyllable(syllables, w), w);
});

test("Wikipedia: tiếng sau thuộc về từ kế tiếp thì không tính", () => {
  const isWord = (w) => isKnown(dict, w);
  assert.ok(!hasPhrase("Nuôi cá bè phát triển trên sông", "bè phát", isWord));
  assert.ok(hasPhrase("Nuôi cá bè phát triển trên sông", "bè phát")); // only the dictionary can tell
  assert.ok(hasPhrase("Nhiều người thích ăn há cảo, bánh bao", "há cảo", isWord));
});

test("từ gần giống một từ có sẵn thì bị nghi là viết sai", () => {
  const full = buildDictionary([read("dictionary.txt"), read("wiktionary.txt")]);
  assert.equal(lookalike(full, "mọc nhĩ"), "mộc nhĩ");
  assert.equal(lookalike(full, "kiệt suất"), "kiệt xuất");
  for (const w of ["ham chơi", "giả ngu", "thái cát", "số sáu", "chó con", "nhĩ căn"]) assert.equal(lookalike(full, w), null, w);
});

test("Wikipedia: phải có đủ số bài dùng từ đó", () => {
  const articles = (n) => Array(n).fill("Nhiều người thích ăn há cảo, bánh bao");
  assert.ok(!enoughArticles(articles(MIN_ARTICLES - 1), "há cảo"));
  assert.ok(enoughArticles(articles(MIN_ARTICLES), "há cảo"));
});
