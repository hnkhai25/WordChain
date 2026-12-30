import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ChainGame, Game, Scoreboard, buildDictionary, candidates, followers, groupOf, hasFunctionWord, initialsOf, isKnown,
  suggestLetters, suggestStart, wordKey,
} from "../web/logic.js";
import { hasPhrase, isOnWiki } from "../web/wiki.js";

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

test("hết từ thì hoà", () => {
  const g = new Game(buildDictionary("cá heo\ncơ hội"), "ch", two);
  g.play("cá heo");
  g.play("cơ hội");
  assert.ok(g.over && g.exhausted);
  assert.equal(g.winners.length, 2);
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
  assert.ok(g.exhausted);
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
  assert.ok(hasPhrase("chứ còn giả ngu đần như", "giả ngu", isWord)); // still accepted when the next syllable forms a word of its own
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
  assert.equal(g.over, false); // a dead end does not end the game by itself
  assert.equal(g.missed.length, 0);
  g.giveUp();
  assert.ok(g.over && !g.exhausted);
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

test("tỉ số: cộng dồn số ván thắng, ván hoà không ai được điểm", () => {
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
  score.add({ exhausted: true, winners: g.players });
  assert.equal(score.played, 4);
  assert.deepEqual(g.players.map((p) => score.of(p)), [2, 1]);
});
