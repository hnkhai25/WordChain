// Chat and reactions inside a room, shared by both games. The page must have the #chat box.
import { EMOTIONS, THROWS, emotionIcon, floatUp, throwAt } from "./react.js";
import { $, el } from "./ui.js";

const MAX_SHOWN = 40; // older messages are removed from the chat box

// room(): the current room or null. cardOf(id): that player's card, if they have one.
// sent(): called after a reaction is sent, to give the focus back to the game.
export function createSocial({ room, cardOf, sent = () => {} }) {
  const chats = new Map(); // message number -> { name, color, text, thread }, what replies point at
  let replyTo = null; // number of the message being replied to
  let popup = null; // the open picker
  let shown = []; // lines in the chat box, oldest first
  let outbox = []; // messages waiting to be sent, one at a time
  let sending = false;

  // Appears when a message arrives while older ones are being read
  const jump = el("button", "↓ Tin mới", "chat-new");
  jump.type = "button";
  jump.hidden = true;
  const jumpBox = el("div", null, "chat-jump");
  jumpBox.append(jump);
  $("chat-log").after(jumpBox);

  const atBottom = () => {
    const log = $("chat-log");
    return log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  };

  function scrollChat() {
    $("chat-log").scrollTop = $("chat-log").scrollHeight;
    jump.hidden = true;
  }

  // Keep the latest lines only. When the first message of a thread goes, its first reply takes its place.
  function keep(line) {
    shown.push(line);
    while (shown.length > MAX_SHOWN) {
      const old = shown.shift();
      const replies = old.querySelector(":scope > ul");
      if (replies) {
        const [next, ...rest] = replies.children;
        if (rest.length) next.appendChild(el("ul")).append(...rest);
        for (const info of chats.values()) if (info.thread === old) info.thread = next;
        old.replaceWith(next);
      } else {
        const list = old.parentElement;
        old.remove();
        if (list.tagName === "UL" && !list.children.length) list.remove();
      }
      chats.delete(Number(old.dataset.n));
    }
  }

  // Follow new messages only if the reader was at the bottom already
  function follow(wasAtBottom) {
    if (wasAtBottom) scrollChat();
    else jump.hidden = false;
  }

  function addChat(event) {
    const stick = atBottom() || event.id === room().id; // your own message is always shown
    const name = room().members.get(event.id), color = room().colors.get(event.id);
    const line = el("li", null, `c${color}`);
    line.append(el("strong", `${name}: `), event.text); // inserted as text, never as HTML
    // A reply sits indented under the message it answers, replies to a reply stay in that same thread
    const answered = chats.get(event.reply)?.thread;
    const thread = answered?.isConnected ? answered : line; // the old message may have been dropped
    if (event.n) {
      line.dataset.n = event.n;
      chats.set(event.n, { name, color, text: event.text, thread });
      const reply = el("button", "↩", "reply");
      reply.type = "button";
      reply.title = "Trả lời";
      reply.setAttribute("aria-label", "Trả lời");
      reply.onclick = () => { setReply(event.n); $("chat-text").focus(); };
      line.append(" ", reply);
    }
    if (thread !== line) {
      const replies = thread.querySelector("ul") || thread.appendChild(el("ul"));
      replies.append(line);
    }
    $("chat-log").append(thread); // a thread with a new reply moves down, so nobody misses it
    keep(line);
    follow(stick);
  }

  // A line from the game itself, not from a player
  function note(text) {
    const stick = atBottom();
    const line = el("li", text, "note");
    $("chat-log").append(line);
    keep(line);
    follow(stick);
  }

  // Show which message the next one replies to, or nothing
  function setReply(number) {
    replyTo = number;
    const quoted = chats.get(number);
    $("reply-bar").hidden = !quoted;
    if (!quoted) return $("reply-to").replaceChildren();
    $("reply-to").className = `c${quoted.color}`;
    $("reply-to").replaceChildren("Trả lời ", el("strong", `${quoted.name}: `), quoted.text);
  }

  function sendChat(event) {
    event.preventDefault();
    const input = $("chat-text");
    const text = input.value.trim();
    if (!text || !room()) return;
    input.value = "";
    outbox.push({ text, reply: replyTo });
    setReply(null);
    sendOutbox();
  }

  // The server refuses messages that follow each other too quickly, so wait and try those again
  async function sendOutbox() {
    if (sending) return;
    sending = true;
    let tries = 0;
    while (outbox.length && room()) {
      const target = room(), queue = outbox;
      try {
        await target.send({ type: "chat", ...queue[0] });
        queue.shift();
        tries = 0;
      } catch (err) {
        if (room() !== target) continue;
        if (err.status === 429 && ++tries < 5) {
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }
        giveBack(queue.splice(0));
        tries = 0;
      }
    }
    sending = false;
  }

  // Nothing is lost silently: the first unsent message goes back in the box, the others are listed
  function giveBack(unsent) {
    const input = $("chat-text");
    if (!input.value) {
      const [first] = unsent.splice(0, 1);
      input.value = first.text;
      setReply(first.reply);
    }
    for (const { text } of unsent) note(`— Chưa gửi được: “${text}” —`);
  }

  function closeReactions() {
    popup?.remove();
    popup = null;
  }

  // Small button next to the name, showing the card is clickable (clicking anywhere on it works too)
  function reactButton(player) {
    const button = el("button", player.you ? null : "🍅", "react-open");
    button.type = "button";
    if (player.you) button.append($("react-toggle").querySelector("svg").cloneNode(true));
    button.title = player.you ? "Thả cảm xúc" : `Ném đồ vào ${player.name}`;
    button.setAttribute("aria-label", button.title);
    return button;
  }

  // Own card (or the chat button) offers emotions, another card offers things to throw at that player
  function openReactions(anchor, player) {
    const wasOpen = popup?.parentElement === anchor;
    closeReactions();
    if (wasOpen) return;
    const own = !player || player.you;
    if (!own && !room().members.has(player.id)) return; // that player has left the room
    popup = el("div", null, "react-pop");
    popup.setAttribute("role", "group");
    popup.setAttribute("aria-label", own ? "Cảm xúc" : `Ném vào ${player.name}`);
    const choices = own
      ? Object.entries(EMOTIONS).map(([kind, label]) => [kind, emotionIcon(kind), label])
      : Object.entries(THROWS).map(([kind, [emoji, label]]) => [kind, emoji, label]);
    for (const [kind, icon, label] of choices) {
      const button = el("button", null, "emoji");
      button.append(icon);
      button.type = "button";
      button.title = label;
      button.setAttribute("aria-label", label);
      button.onclick = () => { closeReactions(); sendReaction(kind, own ? undefined : player.id); };
      popup.append(button);
    }
    anchor.append(popup);
  }

  // Put the reaction button on a player's card and open the picker when the card is clicked
  function makeReactive(card, title, player) {
    title.append(reactButton(player));
    card.onclick = (e) => { if (!e.target.closest(".react-pop")) openReactions(card, player); };
  }

  function sendReaction(what, to) {
    room().send({ type: "react", what, to }).catch(() => {}); // the server ignores clicks that come too fast
    sent();
  }

  function showReaction(event) {
    if ($("play").hidden) return;
    const from = cardOf(event.id) || $("chat"); // spectators have no card
    if (Object.hasOwn(EMOTIONS, event.what)) return floatUp(from, event.what);
    const card = cardOf(event.to);
    if (card && Object.hasOwn(THROWS, event.what)) throwAt(from, card, event.what);
  }

  // Forget everything when leaving the room
  function reset() {
    $("chat").hidden = true;
    closeReactions();
    $("chat-log").replaceChildren();
    chats.clear();
    shown = [];
    setReply(null);
    $("chat-text").value = "";
    outbox = [];
    jump.hidden = true;
  }

  $("chat-form").onsubmit = sendChat;
  jump.onclick = scrollChat;
  $("chat-log").addEventListener("scroll", () => { if (atBottom()) jump.hidden = true; });
  $("react-toggle").onclick = () => openReactions($("chat"));
  // Clicking outside or pressing Esc closes the picker
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".react-pop, .player, #react-toggle")) closeReactions();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeReactions(); setReply(null); } });
  $("reply-cancel").onclick = () => { setReply(null); $("chat-text").focus(); };

  return {
    addChat, note, scrollChat, showReaction, closeReactions, makeReactive, reset,
    replying: () => replyTo !== null,
  };
}
