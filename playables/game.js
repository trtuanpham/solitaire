(() => {
  "use strict";

  const SUITS = ["spades", "hearts", "clubs", "diamonds"];
  const SUIT_GLYPHS = {
    spades: "♠",
    hearts: "♥",
    clubs: "♣",
    diamonds: "♦"
  };
  const SUIT_NAMES = {
    spades: "Spades",
    hearts: "Hearts",
    clubs: "Clubs",
    diamonds: "Diamonds"
  };
  const RANK_LABELS = {
    1: "A",
    2: "2",
    3: "3",
    4: "4",
    5: "5",
    6: "6",
    7: "7",
    8: "8",
    9: "9",
    10: "10",
    11: "J",
    12: "Q",
    13: "K"
  };

  const IDS = {
    board: "board",
    stock: "stock-pile",
    stockCount: "stock-count",
    waste: "waste-pile",
    foundations: [
      "foundation-0",
      "foundation-1",
      "foundation-2",
      "foundation-3"
    ],
    tableau: [
      "tableau-0",
      "tableau-1",
      "tableau-2",
      "tableau-3",
      "tableau-4",
      "tableau-5",
      "tableau-6"
    ],
    moves: "move-count",
    timer: "timer-display",
    status: "status-message",
    undoBtn: "btn-undo",
    hintBtn: "btn-hint",
    newDealBtn: "btn-new-deal",
    helpBtn: "btn-help",
    helpModal: "help-modal",
    helpClose: "btn-close-help",
    winModal: "win-modal",
    winSummary: "win-summary",
    winNewDeal: "btn-win-new-deal",
    toast: "feedback-toast"
  };

  const state = {
    stock: [],
    waste: [],
    wastePackets: [],
    wasteCollapsed: false,
    checkedDeck: null,
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], []],
    undoStack: [],
    moves: 0,
    elapsedSeconds: 0,
    timerStarted: false,
    won: false,
    selected: null,
    hint: null,
    invalidTarget: null,
    statusText: "Ready. Draw or move a card to begin.",
    toastText: "",
    toastKind: "info",
    helpOpen: false,
    drag: null
  };

  let timerInterval = null;
  let toastTimeout = null;
  let invalidTimeout = null;
  let cardSeq = 0;

  function isRedSuit(suit) {
    return suit === "hearts" || suit === "diamonds";
  }

  function cardLabel(card) {
    return `${RANK_LABELS[card.rank]} ${SUIT_GLYPHS[card.suit]}`;
  }

  function createDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank += 1) {
        cardSeq += 1;
        deck.push({
          id: `c-${suit}-${rank}-${cardSeq}`,
          suit,
          rank,
          color: isRedSuit(suit) ? "red" : "black",
          faceUp: false
        });
      }
    }
    return deck;
  }

  function shuffleDeck(deck) {
    const arr = deck.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function cloneCard(card) {
    return {
      id: card.id,
      suit: card.suit,
      rank: card.rank,
      color: card.color,
      faceUp: card.faceUp
    };
  }

  function clonePile(pile) {
    return pile.map(cloneCard);
  }

  function snapshotState() {
    return {
      stock: clonePile(state.stock),
      waste: clonePile(state.waste),
      wastePackets: state.wastePackets.slice(),
      wasteCollapsed: state.wasteCollapsed,
      checkedDeck: state.checkedDeck,
      foundations: state.foundations.map(clonePile),
      tableau: state.tableau.map(clonePile),
      moves: state.moves,
      elapsedSeconds: state.elapsedSeconds,
      timerStarted: state.timerStarted,
      won: state.won
    };
  }

  function restoreSnapshot(snap) {
    state.stock = clonePile(snap.stock);
    state.waste = clonePile(snap.waste);
    state.wastePackets = snap.wastePackets?.slice() || (state.waste.length ? [state.waste.length] : []);
    state.wasteCollapsed = Boolean(snap.wasteCollapsed);
    state.checkedDeck = snap.checkedDeck || null;
    state.foundations = snap.foundations.map(clonePile);
    state.tableau = snap.tableau.map(clonePile);
    state.moves = snap.moves;
    state.elapsedSeconds = snap.elapsedSeconds;
    state.timerStarted = snap.timerStarted;
    state.won = snap.won;
    state.selected = null;
    state.hint = null;
    state.invalidTarget = null;
  }

  const youtube = window.ytgame;
  let cloudLoaded = false;
  let pendingSave;
  let saving = false;
  let lastSaved;
  let platformPaused = false;
  let platformAudioEnabled = true;
  const pausedAnimations = new Set();

  async function flushSaves() {
    if (!cloudLoaded || saving) return;
    saving = true;
    try {
      while (pendingSave !== undefined) {
        const data = pendingSave;
        pendingSave = undefined;
        if (data !== lastSaved) {
          await youtube.game.saveData(data);
          lastSaved = data;
        }
      }
    } catch (error) {
      // Keep playing. The next move or pause sends a fresh snapshot.
      console.warn("Could not save game progress.", error);
    } finally {
      saving = false;
    }
  }

  function saveGame() {
    if (!cloudLoaded) return;
    pendingSave = JSON.stringify({
      version: 1,
      game: {...snapshotState(), undoStack: state.undoStack.slice(-100),
        deal, cardSeq, theme: document.body.dataset.theme},
      best,
      soundEnabled
    });
    void flushSaves();
  }

  function syncAudio() {
    if (soundOutput) soundOutput.gain.value = canPlaySound() ? 1 : 0;
  }

  function canPlaySound() {
    return soundEnabled && platformAudioEnabled && !platformPaused;
  }

  function pauseFromYouTube() {
    platformPaused = true;
    document.body.inert = true;
    stopTimer();
    syncAudio();
    for (const animation of document.getAnimations()) {
      if (animation.playState !== "running") continue;
      animation.pause();
      pausedAnimations.add(animation);
    }
    saveGame();
  }

  function resumeFromYouTube() {
    platformPaused = false;
    document.body.inert = false;
    syncAudio();
    for (const animation of pausedAnimations) {
      if (animation.playState === "paused") animation.play();
    }
    pausedAnimations.clear();
    if (state.timerStarted) ensureTimerRunning();
    const gameOver = document.getElementById("game-over");
    if (!gameOver.open) {
      gameOverShown = false;
      checkGameOver();
    }
  }

  // Returns false when there is no unfinished, intact game to resume.
  function loadGame(saved) {
    try {
      const cards = [saved.stock, saved.waste, ...saved.foundations, ...saved.tableau].flat();
      if (saved.won || new Set(cards.map(card => card.suit + card.rank)).size !== 52) return false;
      restoreSnapshot(saved);
      state.undoStack = saved.undoStack;
      deal = saved.deal;
      cardSeq = saved.cardSeq;
      if (saved.theme) document.body.dataset.theme = saved.theme;
    } catch {
      return false;
    }
    if (state.timerStarted) ensureTimerRunning();
    setStatus("Game resumed.");
    renderAll();
    return true;
  }

  function stopTimer() {
    if (timerInterval !== null) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function ensureTimerRunning() {
    if (state.won || platformPaused) return;
    state.timerStarted = true;
    if (timerInterval !== null) return;
    timerInterval = setInterval(() => {
      if (!state.won && state.timerStarted && !state.helpOpen) {
        state.elapsedSeconds += 1;
        renderStats();
      }
    }, 1000);
  }

  function formatTime(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function showToast(message, kind = "info") {
    state.toastText = message;
    state.toastKind = kind;
    const el = document.getElementById(IDS.toast);
    if (el) {
      el.textContent = message;
      el.className = `feedback-toast is-visible is-${kind}`;
    }
    if (toastTimeout !== null) {
      clearTimeout(toastTimeout);
    }
    toastTimeout = setTimeout(() => {
      state.toastText = "";
      const toastEl = document.getElementById(IDS.toast);
      if (toastEl) {
        toastEl.className = "feedback-toast";
      }
    }, 2400);
  }

  function setStatus(message) {
    state.statusText = message;
    const el = document.getElementById(IDS.status);
    if (el) {
      el.textContent = message;
    }
  }

  const cardSounds = {
    draw: {duration:.14, attack:.023, cutoff:2900, brush:.48, tap:.10},
    deal: {duration:.082, attack:.012, cutoff:2100, brush:.27, tap:.27},
    move: {duration:.10, attack:.008, cutoff:1550, brush:.17, tap:.48}
  };
  let audio, soundOutput, cardClips;
  let soundEnabled = true;

  // Short bursts of filtered noise model the paper sliding and the card hitting felt.
  function makeCardClip({duration, attack, cutoff, brush, tap}) {
    const rate = audio.sampleRate;
    const clip = audio.createBuffer(1, Math.ceil(duration * rate), rate);
    const samples = clip.getChannelData(0);
    const smoothing = 1 - Math.exp(-2 * Math.PI * cutoff / rate);
    let paper = 0, felt = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate;
      const noise = Math.random() * 2 - 1;
      paper += smoothing * (noise - paper);
      felt += .08 * (noise - felt);
      const slide = Math.min(1, t / attack) * Math.exp(-4 * t / duration);
      const hitTime = t - attack;
      const impact = hitTime < 0 ? 0 : Math.min(1, hitTime / .002) * Math.exp(-hitTime / .009);
      const tail = Math.min(1, (duration - t) / .012);
      samples[i] = ((noise - paper) * slide * brush + felt * impact * tap * 2) * tail;
    }
    return clip;
  }

  async function playSound(name, count = 1) {
    if (!canPlaySound()) return;
    const status = document.getElementById("sound-status");
    try {
      if (!audio || audio.state === "closed") {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        audio = new AudioContextClass();
        soundOutput = audio.createGain();
        soundOutput.connect(audio.destination);
        cardClips = Object.fromEntries(Object.entries(cardSounds).map(([key, sound]) => [key, makeCardClip(sound)]));
      }
      if (audio.state !== "running") await audio.resume();
      if (!canPlaySound()) return;
      status.textContent = "";
      const effects = name === "test" ? ["draw", "deal", "deal", "deal", "move"] : Array(count).fill(name);
      const offsets = name === "test" ? [0, .32, .40, .48, .76] : effects.map((_, i) => i * (name === "deal" ? .08 : .13));
      const start = audio.currentTime + .015;
      effects.forEach((effect, index) => {
        const source = audio.createBufferSource();
        source.buffer = cardClips[effect];
        source.connect(soundOutput);
        source.onended = () => source.disconnect();
        source.start(start + offsets[index]);
      });
      if (name === "test") {
        const probe = audio.createAnalyser();
        soundOutput.connect(probe);
        const samples = new Float32Array(probe.fftSize);
        setTimeout(() => {
          probe.getFloatTimeDomainData(samples);
          soundOutput.disconnect(probe);
          if (canPlaySound()) status.textContent = samples.some(x => Math.abs(x) > .01)
            ? "Audio signal detected" : "No signal. Try again.";
        }, 80);
      }
    } catch {
      status.textContent = "Audio unavailable. Try again.";
    }
  }

  function triggerInvalid(targetKey, message) {
    state.selected = null; // otherwise the next tap retries the rejected card
    state.invalidTarget = targetKey;
    setStatus(message);
    renderBoard();
    if (invalidTimeout !== null) {
      clearTimeout(invalidTimeout);
    }
    invalidTimeout = setTimeout(() => {
      state.invalidTarget = null;
      renderBoard();
    }, 520);
  }

  function newDeal() {
    deal++;
    stopTimer();
    const deck = shuffleDeck(createDeck());
    state.stock = [];
    state.waste = [];
    state.wastePackets = [];
    state.wasteCollapsed = false;
    state.checkedDeck = null;
    state.foundations = [[], [], [], []];
    state.tableau = [[], [], [], [], [], [], []];
    state.undoStack = [];
    state.moves = 0;
    state.elapsedSeconds = 0;
    state.timerStarted = false;
    state.won = false;
    state.selected = null;
    state.hint = null;
    state.invalidTarget = null;
    state.drag = null;

    let cursor = 0;
    for (let col = 0; col < 7; col += 1) {
      for (let row = 0; row <= col; row += 1) {
        const card = deck[cursor];
        cursor += 1;
        card.faceUp = row === col;
        state.tableau[col].push(card);
      }
    }
    while (cursor < deck.length) {
      const card = deck[cursor];
      cursor += 1;
      card.faceUp = false;
      state.stock.push(card);
    }

    setStatus("New deal. Draw from the stock or select a card.");
    renderAll();
  }

  function foundationCount() {
    return state.foundations.reduce((sum, pile) => sum + pile.length, 0);
  }

  function checkWin() {
    if (foundationCount() === 52) {
      state.won = true;
      stopTimer();
      setStatus("Congratulations! All 52 cards are on the foundations.");
      renderAll();
      const winModal = document.getElementById(IDS.winModal);
      const winSummary = document.getElementById(IDS.winSummary);
      if (winSummary) {
        winSummary.textContent = `Finished in ${state.moves} moves and ${formatTime(state.elapsedSeconds)}.`;
      }
      if (winModal) {
        winModal.classList.add("is-open");
        winModal.setAttribute("aria-hidden", "false");
      }
      return true;
    }
    return false;
  }

  function canMoveToFoundation(card, foundationIndex) {
    if (!card || !card.faceUp) return false;
    const pile = state.foundations[foundationIndex];
    const expectedSuit = SUITS[foundationIndex];
    if (card.suit !== expectedSuit) return false;
    if (pile.length === 0) {
      return card.rank === 1;
    }
    const top = pile[pile.length - 1];
    return top.suit === card.suit && card.rank === top.rank + 1;
  }

  function canMoveToTableau(cards, colIndex) {
    if (!cards || cards.length === 0) return false;
    const lead = cards[0];
    if (!lead.faceUp) return false;
    const pile = state.tableau[colIndex];
    if (pile.length === 0) {
      return lead.rank === 13;
    }
    const top = pile[pile.length - 1];
    if (!top.faceUp) return false;
    return top.color !== lead.color && top.rank === lead.rank + 1;
  }

  function getSourceCards(source) {
    if (!source) return [];
    if (source.zone === "waste") {
      if (state.waste.length === 0) return [];
      return [state.waste[state.waste.length - 1]];
    }
    if (source.zone === "foundation") {
      const pile = state.foundations[source.index];
      if (!pile || pile.length === 0) return [];
      return [pile[pile.length - 1]];
    }
    if (source.zone === "tableau") {
      const pile = state.tableau[source.index];
      if (!pile || source.cardIndex < 0 || source.cardIndex >= pile.length) return [];
      const slice = pile.slice(source.cardIndex);
      if (slice.some((c) => !c.faceUp)) return [];
      return slice;
    }
    return [];
  }

  function flipTableauTopIfNeeded(colIndex) {
    const pile = state.tableau[colIndex];
    if (pile.length > 0) {
      const top = pile[pile.length - 1];
      if (!top.faceUp) {
        top.faceUp = true;
        return true;
      }
    }
    return false;
  }

  let stockAnimating = false;
  function handleStockClick() {
    if (state.won || stockAnimating) return;
    ensureTimerRunning();
    state.hint = null;
    state.selected = null;
    state.invalidTarget = null;

    const snap = snapshotState();
    if (state.stock.length > 0) {
      const drawn = [];
      for (let i = 0, count = Math.min(3, state.stock.length); i < count; i++) {
        const card = state.stock.pop();
        card.faceUp = true;
        state.waste.push(card);
        drawn.push(card);
      }
      state.undoStack.push(snap);
      state.wastePackets.push(drawn.length);
      state.wasteCollapsed = false;
      state.moves += 1;
      playSound("draw", drawn.length);
      setStatus(`Drew ${drawn.length} cards. ${cardLabel(drawn[drawn.length - 1])} is playable.`);
    } else if (state.waste.length > 0) {
      state.stock = state.waste.slice().reverse().map(card => {
        const copy = cloneCard(card);
        copy.faceUp = false;
        return copy;
      });
      state.checkedDeck = state.waste.map(card => card.id).join(",");
      state.waste = [];
      state.wastePackets = [];
      state.wasteCollapsed = false;
      state.undoStack.push(snap);
      state.moves += 1;
      setStatus("Waste returned to the stock.");
    } else {
      triggerInvalid("stock", "The stock is empty.");
      return;
    }

    stockAnimating = true;
    renderAll();
    const animations = [IDS.stock, IDS.waste].flatMap(id =>
      document.getElementById(id)?.getAnimations({subtree:true}) || []);
    Promise.allSettled(animations.map(animation => animation.finished))
      .then(() => { stockAnimating = false; });
  }

  function executeMove(source, target) {
    if (state.won) return false;
    if (!source || !target) return false;
    if (source.zone === target.zone && source.index === target.index) return false;

    const moving = getSourceCards(source);
    if (moving.length === 0) return false;

    if (target.zone === "foundation") {
      if (moving.length !== 1) {
        triggerInvalid(`foundation-${target.index}`, "Move one card at a time to a foundation.");
        return false;
      }
      if (!canMoveToFoundation(moving[0], target.index)) {
        triggerInvalid(
          `foundation-${target.index}`,
          `Cannot place ${cardLabel(moving[0])} on the foundation for ${SUIT_NAMES[SUITS[target.index]]}.`
        );
        return false;
      }
      const snap = snapshotState();
      ensureTimerRunning();

      if (source.zone === "waste") {
        state.waste.pop();
        state.checkedDeck = null;
        state.wastePackets[state.wastePackets.length - 1] -= 1;
        if (state.wastePackets.at(-1) === 0) {
          state.wastePackets.pop();
          state.wasteCollapsed = true;
        }
      } else if (source.zone === "foundation") {
        state.foundations[source.index].pop();
      } else if (source.zone === "tableau") {
        state.tableau[source.index].pop();
        flipTableauTopIfNeeded(source.index);
      }

      state.foundations[target.index].push(moving[0]);
      state.undoStack.push(snap);
      state.moves += 1;
      state.selected = null;
      state.hint = null;
      state.invalidTarget = null;
      setStatus(`Moved ${cardLabel(moving[0])} to the foundation for ${SUIT_NAMES[SUITS[target.index]]}.`);
      playSound("move");
      if (!checkWin()) {
        renderAll();
      }
      return true;
    }

    if (target.zone === "tableau") {
      if (!canMoveToTableau(moving, target.index)) {
        triggerInvalid(
          `tableau-${target.index}`,
          `Cannot place ${cardLabel(moving[0])} on column ${target.index + 1}.`
        );
        return false;
      }
      const snap = snapshotState();
      ensureTimerRunning();

      if (source.zone === "waste") {
        state.waste.pop();
        state.checkedDeck = null;
        state.wastePackets[state.wastePackets.length - 1] -= 1;
        if (state.wastePackets.at(-1) === 0) {
          state.wastePackets.pop();
          state.wasteCollapsed = true;
        }
      } else if (source.zone === "foundation") {
        state.foundations[source.index].pop();
      } else if (source.zone === "tableau") {
        state.tableau[source.index].splice(source.cardIndex);
        flipTableauTopIfNeeded(source.index);
      }

      for (const card of moving) {
        state.tableau[target.index].push(card);
      }
      state.undoStack.push(snap);
      state.moves += 1;
      state.selected = null;
      state.hint = null;
      state.invalidTarget = null;
      playSound("move");
      setStatus(`Moved ${cardLabel(moving[0])} to column ${target.index + 1}.`);
      renderAll();
      return true;
    }

    return false;
  }

  function tryQuickFoundation(source) {
    const cards = getSourceCards(source);
    if (cards.length !== 1) return false;
    const card = cards[0];
    for (let f = 0; f < 4; f += 1) {
      if (canMoveToFoundation(card, f)) {
        return executeMove(source, { zone: "foundation", index: f });
      }
    }
    return false;
  }

  function quickAutoMove(source) {
    if (tryQuickFoundation(source)) return true;
    const cards = getSourceCards(source);
    const index = state.tableau.findIndex((pile, i) =>
      !(source.zone === "tableau" && source.index === i) &&
      canMoveToTableau(cards, i));
    if (index >= 0) return executeMove(source, {zone:"tableau", index});
    state.selected = null;
    setStatus("No valid destination for this card.");
    renderBoard();
    const blocked = cards[0] && document.querySelector('[data-id="' + cards[0].id + '"]');
    if (blocked) {
      if (!reduceMotion.matches) blocked.animate([0,-6,5,-4,3,0].map(x=>({translate:x+"px"})),280);
    }
    return false;
  }

  function undoMove() {
    if (state.undoStack.length === 0) {
      setStatus("No moves to undo.");
      return;
    }
    const snap = state.undoStack.pop();
    playSound("move");
    restoreSnapshot(snap);
    const winModal = document.getElementById(IDS.winModal);
    if (winModal) {
      winModal.classList.remove("is-open");
      winModal.setAttribute("aria-hidden", "true");
    }
    if (state.timerStarted && !state.won) {
      ensureTimerRunning();
    }
    setStatus("Previous move undone.");
    renderAll();
  }

  // A move is left when something can still change the table; shuffling cards back and forth does not count.
  // shortcut: a card taken back from a foundation is only followed one card deep.
  function hasMove() {
    if (state.stock.length > 0) return true;
    const drawable = state.waste.length ? [state.waste[state.waste.length - 1]] : [];
    for (let i = 2; i < state.waste.length; i += 3) drawable.push(state.waste[i]);
    const fits = card => state.foundations.some((_, f) => canMoveToFoundation(card, f));
    if (drawable.some(card => fits(card) || state.tableau.some((_, d) => canMoveToTableau([card], d)))) return true;

    const runs = []; // leads that would be worth placing on a card taken back from a foundation
    for (let col = 0; col < 7; col += 1) {
      const pile = state.tableau[col];
      if (!pile.length) continue;
      const first = pile.findIndex(c => c.faceUp);
      if (!pile[pile.length - 1].faceUp || fits(pile[pile.length - 1])) return true;
      runs.push(pile[first]);
      for (let i = first; i < pile.length; i += 1) {
        // A whole run frees a card or a column; part of a run only helps if the card under it can go up.
        if (i > first && !fits(pile[i - 1])) continue;
        if (i === 0 && pile[0].rank === 13) continue;
        if (state.tableau.some((_, d) => d !== col && canMoveToTableau(pile.slice(i), d))) return true;
      }
    }

    return state.foundations.some(pile => {
      const top = pile[pile.length - 1];
      return top && state.tableau.some((_, d) => canMoveToTableau([top], d)) &&
        [...drawable, ...runs].some(c => c.color !== top.color && c.rank === top.rank - 1);
    });
  }

  let gameOverShown = false;
  function checkGameOver() {
    const dialog = document.getElementById("game-over");
    const checked = state.waste.length === 0 ||
      (state.checkedDeck !== null && state.checkedDeck === state.waste.map(card => card.id).join(","));
    if (state.won || !checked || hasMove()) {
      gameOverShown = false;
      if (dialog.open) dialog.close();
      return;
    }
    if (gameOverShown) return; // once dismissed, stay out of the way until the table can move again
    gameOverShown = true;
    setTimeout(() => {
      if (state.won || state.stock.length ||
        (state.waste.length && state.checkedDeck !== state.waste.map(card => card.id).join(",")) ||
        hasMove() || dialog.open) return;
      dialog.returnValue = "";
      dialog.showModal();
    }, 900); // let the last card land first
  }

  function findHint() {
    // 1. Waste top to foundation
    if (state.waste.length > 0) {
      const topWaste = state.waste[state.waste.length - 1];
      for (let f = 0; f < 4; f += 1) {
        if (canMoveToFoundation(topWaste, f)) {
          return {
            source: { zone: "waste", index: 0, cardIndex: state.waste.length - 1 },
            target: { zone: "foundation", index: f },
            text: `Hint: Move ${cardLabel(topWaste)} from the waste to the foundation for ${SUIT_NAMES[SUITS[f]]}.`
          };
        }
      }
    }

    // 2. Tableau top to foundation
    for (let col = 0; col < 7; col += 1) {
      const pile = state.tableau[col];
      if (pile.length === 0) continue;
      const top = pile[pile.length - 1];
      for (let f = 0; f < 4; f += 1) {
        if (canMoveToFoundation(top, f)) {
          return {
            source: { zone: "tableau", index: col, cardIndex: pile.length - 1 },
            target: { zone: "foundation", index: f },
            text: `Hint: Move ${cardLabel(top)} from column ${col + 1} to the foundation for ${SUIT_NAMES[SUITS[f]]}.`
          };
        }
      }
    }

    // 3. Tableau face-up run to another tableau column (avoid pointless King empty-to-empty)
    for (let col = 0; col < 7; col += 1) {
      const pile = state.tableau[col];
      const firstFaceUp = pile.findIndex((c) => c.faceUp);
      if (firstFaceUp === -1) continue;
      const lead = pile[firstFaceUp];
      const revealsHidden = firstFaceUp > 0;
      for (let dest = 0; dest < 7; dest += 1) {
        if (dest === col) continue;
        const destPile = state.tableau[dest];
        if (destPile.length === 0 && lead.rank === 13 && !revealsHidden) continue;
        if (canMoveToTableau(pile.slice(firstFaceUp), dest)) {
          return {
            source: { zone: "tableau", index: col, cardIndex: firstFaceUp },
            target: { zone: "tableau", index: dest },
            text: `Hint: Move ${cardLabel(lead)} from column ${col + 1} to column ${dest + 1}.`
          };
        }
      }
    }

    // 4. Waste top to tableau
    if (state.waste.length > 0) {
      const topWaste = state.waste[state.waste.length - 1];
      for (let dest = 0; dest < 7; dest += 1) {
        if (canMoveToTableau([topWaste], dest)) {
          return {
            source: { zone: "waste", index: 0, cardIndex: state.waste.length - 1 },
            target: { zone: "tableau", index: dest },
            text: `Hint: Move ${cardLabel(topWaste)} from the waste to column ${dest + 1}.`
          };
        }
      }
    }

    // 5. Stock draw
    if (state.stock.length > 0) {
      return {
        source: { zone: "stock", index: 0 },
        target: { zone: "waste", index: 0 },
        text: "Hint: Draw up to 3 cards from the stock."
      };
    }
    if (state.waste.length > 0) {
      return {
        source: { zone: "stock", index: 0 },
        target: { zone: "stock", index: 0 },
        text: "Hint: Return the waste to the stock."
      };
    }
    return null;
  }

  function showHint() {
    if (state.won) return;
    const hint = findHint();
    if (!hint) {
      setStatus("No legal moves. Undo a move or start a new deal.");
      showToast("No legal moves", "invalid");
      return;
    }
    state.hint = hint;
    state.selected = null;
    setStatus(hint.text);
    renderBoard();
  }

  function isSameSource(a, b) {
    if (!a || !b) return false;
    return a.zone === b.zone && a.index === b.index && (a.cardIndex ?? -1) === (b.cardIndex ?? -1);
  }

  function refreshSelection() {
    const ids = new Set(getSourceCards(state.selected).map(card => card.id));
    document.querySelectorAll("#board .card[data-id]").forEach(el => {
      el.classList.toggle("is-selected", ids.has(el.dataset.id));
      if (!state.hint) el.classList.remove("is-hint");
    });
    if (!state.hint) document.querySelectorAll("#board .is-hint, #board .is-hint-target")
      .forEach(el => el.classList.remove("is-hint", "is-hint-target"));
  }

  function handleCardOrPileClick(source) {
    if (state.won || state.helpOpen) return;

    if (source.zone === "stock") {
      handleStockClick();
      return;
    }

    if (state.selected) {
      if (isSameSource(state.selected, source)) {
        quickAutoMove(source);
        return;
      }
      if (source.zone === "foundation") {
        executeMove(state.selected, { zone: "foundation", index: source.index });
        return;
      }
      if (source.zone === "tableau") {
        executeMove(state.selected, { zone: "tableau", index: source.index });
        return;
      }
    }

    const cards = getSourceCards(source);
    if (cards.length === 0) {
      if (source.zone === "tableau") {
        triggerInvalid(`tableau-${source.index}`, "Only a king can fill an empty column.");
      }
      return;
    }

    state.selected = source;
    state.hint = null;
    setStatus(`Selected ${cardLabel(cards[0])}. Choose a destination or drag to move.`);
    refreshSelection();
  }

  let dragPreview = null;
  let draggedElements = [];
  function clearDragPreview() {
    dragPreview?.remove();
    dragPreview = null;
    draggedElements.forEach(el => el.classList.remove("is-dragging"));
    draggedElements = [];
  }

  function createCardElement(card, source, isTopOfPile, offsetPx) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.id = card.id;
    btn.className = `card ${card.faceUp ? "is-face-up" : "is-face-down"} ${card.color === "red" ? "is-red" : "is-black"}`;
    btn.style.setProperty("--stack-offset", `${offsetPx}px`);
    btn.setAttribute("data-zone", source.zone);
    btn.setAttribute("data-index", String(source.index));
    if (typeof source.cardIndex === "number") {
      btn.setAttribute("data-card-index", String(source.cardIndex));
    }

    const isSelected =
      state.selected &&
      state.selected.zone === source.zone &&
      state.selected.index === source.index &&
      ((source.zone === "tableau" && source.cardIndex >= state.selected.cardIndex) ||
        source.zone !== "tableau");

    const isHintSource =
      state.hint &&
      state.hint.source.zone === source.zone &&
      state.hint.source.index === source.index &&
      ((source.zone === "tableau" && source.cardIndex >= state.hint.source.cardIndex) ||
        source.zone !== "tableau");

    if (isSelected) btn.classList.add("is-selected");
    if (isHintSource) btn.classList.add("is-hint");

    if (!card.faceUp) {
      btn.setAttribute("aria-label", "Face-down card");
      const back = document.createElement("span");
      back.className = "card-back";
      back.setAttribute("aria-hidden", "true");
      btn.appendChild(back);
    } else {
      const rankText = RANK_LABELS[card.rank];
      const glyph = SUIT_GLYPHS[card.suit];
      btn.setAttribute("aria-label", `${rankText} ${SUIT_NAMES[card.suit]}`);
      btn.draggable = true;

      const cornerTop = document.createElement("span");
      cornerTop.className = "card-corner card-corner--top";
      cornerTop.innerHTML = `<span class="card-rank">${rankText}</span><span class="card-suit-small">${glyph}</span>`;

      const center = document.createElement("span");
      center.className = "card-center-suit";
      center.setAttribute("aria-hidden", "true");
      center.textContent = glyph;

      const cornerBottom = document.createElement("span");
      cornerBottom.className = "card-corner card-corner--bottom";
      cornerBottom.innerHTML = `<span class="card-rank">${rankText}</span><span class="card-suit-small">${glyph}</span>`;

      btn.appendChild(cornerTop);
      btn.appendChild(center);
      btn.appendChild(cornerBottom);

      btn.addEventListener("dragstart", (ev) => {
        if (state.won || state.helpOpen) {
          ev.preventDefault();
          return;
        }
        const moving = getSourceCards(source);
        if (moving.length === 0) {
          ev.preventDefault();
          return;
        }
        clearDragPreview();
        state.drag = source;
        state.selected = null; // a cancelled drag must not leave a card selected
        refreshSelection();
        const firstRect = btn.getBoundingClientRect();
        const board = document.getElementById("board");
        const ids = new Set(moving.map(card => card.id));
        draggedElements = Array.from(board.querySelectorAll(".card[data-id]"))
          .filter(el => ids.has(el.dataset.id));
        const preview = document.createElement("div");
        preview.setAttribute("aria-hidden", "true");
        preview.style.cssText = `position:fixed;left:${firstRect.left}px;top:${firstRect.top}px;pointer-events:none;z-index:-1;container-type:inline-size;`;
        preview.style.width = board.clientWidth + "px";
        let height = firstRect.height;
        draggedElements.forEach(el => {
          const rect = el.getBoundingClientRect();
          const clone = el.cloneNode(true);
          clone.removeAttribute("data-id");
          clone.removeAttribute("id");
          clone.classList.remove("is-selected", "is-hint", "is-dragging");
          clone.style.cssText = "position:absolute;left:0;top:" +
            (rect.top - firstRect.top) + "px;width:" + rect.width +
            "px;height:" + rect.height + "px;transform:none;opacity:1;";
          preview.appendChild(clone);
          height = Math.max(height, rect.bottom - firstRect.top);
        });
        preview.style.height = height + "px";
        board.appendChild(preview);
        dragPreview = preview;
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = "move";
          ev.dataTransfer.setData("text/plain", JSON.stringify(source));
          ev.dataTransfer.setDragImage(preview,
            Math.max(0, ev.clientX - firstRect.left),
            Math.max(0, ev.clientY - firstRect.top));
        }
        requestAnimationFrame(() => {
          preview.remove(); // the browser has its drag image by now
          if (dragPreview === preview) draggedElements.forEach(el => el.classList.add("is-dragging"));
        });
      });

      btn.addEventListener("dragend", () => {
        clearDragPreview();
        state.drag = null;
      });
    }

    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!card.faceUp && source.zone === "stock") {
        handleStockClick();
        return;
      }
      if (!card.faceUp && source.zone === "tableau" && isTopOfPile) {
        flipTableauTopIfNeeded(source.index);
        renderBoard();
        return;
      }
      if (!card.faceUp) return;

      handleCardOrPileClick(source);
    });

    return btn;
  }

  function attachDropTarget(el, target) {
    el.addEventListener("dragover", (ev) => {
      if (state.won || state.helpOpen) return;
      ev.preventDefault();
      if (ev.dataTransfer) {
        ev.dataTransfer.dropEffect = "move";
      }
      el.classList.add("is-drop-target");
    });

    el.addEventListener("dragleave", () => {
      el.classList.remove("is-drop-target");
    });

    el.addEventListener("drop", (ev) => {
      ev.preventDefault();
      el.classList.remove("is-drop-target");
      const source = state.drag;
      clearDragPreview();
      state.drag = null;
      if (source) {
        executeMove(source, target);
      }
    });
  }

  function renderStats() {
    const score = foundationCount()*10;
    if (score > best) {
      best = score;
    }
    for (const [id,value] of Object.entries({score,deal,best})) {
      const node = document.getElementById(id);
      if (node) node.textContent = value;
    }
    const movesEl = document.getElementById(IDS.moves);
    const timerEl = document.getElementById(IDS.timer);
    const stockCountEl = document.getElementById(IDS.stockCount);
    const undoBtn = document.getElementById(IDS.undoBtn);

    if (movesEl) movesEl.textContent = String(state.moves);
    if (timerEl) timerEl.textContent = formatTime(state.elapsedSeconds);
    if (stockCountEl) stockCountEl.textContent = String(state.stock.length);
    if (undoBtn) undoBtn.disabled = state.undoStack.length === 0;
  }

  // Sizing rule: the longest possible column (6 closed cards + K to A) always fits the board height.
  // Spacing is a fixed share of the card width, so only the card size changes with the window.
  const RATIO = .68, UP = .4, DOWN = .12;
  const WASTE_FIRST_LEFT = -100;
  const WASTE_FAN_STEP = 46;
  function fitTable() {
    const board = document.getElementById("board");
    const height = board.clientHeight - parseFloat(getComputedStyle(board).rowGap);
    const card = height / (2 / RATIO + 6 * DOWN + 12 * UP); // top row + longest column
    // 7 cards and 6 gaps of 1% make up the table width.
    document.documentElement.style.setProperty("--table-w", `${Math.floor(card * 7 / .94)}px`);
  }

  function renderBoard() {
    fitTable();
    const cardWidth = document.getElementById(IDS.tableau[0]).clientWidth;
    const stockEl = document.getElementById(IDS.stock);
    const wasteEl = document.getElementById(IDS.waste);
    const statusEl = document.getElementById(IDS.status);

    if (statusEl) statusEl.textContent = state.statusText;

    if (stockEl) {
      const counter = document.getElementById(IDS.stockCount);
      stockEl.replaceChildren(counter);
      stockEl.classList.remove("is-refilling");
      stockEl.classList.toggle("is-invalid", state.invalidTarget === "stock");
      stockEl.classList.toggle(
        "is-hint",
        Boolean(state.hint && state.hint.source.zone === "stock")
      );
      if (state.stock.length > 0) {
        const topCard = state.stock[state.stock.length - 1];
        const cardBtn = createCardElement(topCard, { zone: "stock", index: 0 }, true, 0);
        stockEl.appendChild(cardBtn);
      } else {
        const recycle = document.createElement("span");
        recycle.className = "pile-placeholder pile-placeholder--recycle";
        recycle.textContent = state.waste.length > 0 ? "↻" : "∅";
        stockEl.appendChild(recycle);
      }
    }

    if (wasteEl) {
      wasteEl.innerHTML = "";
      const visibleWaste = state.wasteCollapsed
        ? state.waste.slice(-1)
        : state.waste.slice(-state.wastePackets.at(-1) || state.waste.length || 1);
      visibleWaste.forEach((card, idx) => {
        const isTop = idx === visibleWaste.length - 1;
        const actualIndex = state.waste.length - visibleWaste.length + idx;
        const source = { zone: "waste", index: 0, cardIndex: actualIndex };
        const el = createCardElement(card, source, isTop, 0);
        el.style.left = `${WASTE_FIRST_LEFT + idx * WASTE_FAN_STEP}%`;
        if (!isTop) {
          el.classList.add("is-waste-under");
          el.tabIndex = -1;
          el.inert = true;
          el.style.pointerEvents = "none";
        }
        wasteEl.appendChild(el);
      });
    }

    for (let f = 0; f < 4; f += 1) {
      const fEl = document.getElementById(IDS.foundations[f]);
      if (!fEl) continue;
      fEl.innerHTML = "";
      fEl.classList.toggle("is-invalid", state.invalidTarget === `foundation-${f}`);
      fEl.classList.toggle(
        "is-hint",
        Boolean(state.hint && state.hint.target.zone === "foundation" && state.hint.target.index === f)
      );

      const glyph = document.createElement("span");
      glyph.className = "foundation-glyph";
      glyph.setAttribute("aria-hidden", "true");
      glyph.textContent = SUIT_GLYPHS[SUITS[f]];
      fEl.appendChild(glyph);

      const pile = state.foundations[f];
      // The glyph and previous card stay underneath while the new top card flies in.
      pile.slice(-2).forEach((card, i, shown) => {
        const isTop = i === shown.length - 1;
        const source = { zone: "foundation", index: f, cardIndex: pile.length - shown.length + i };
        const el = createCardElement(card, source, isTop, 0);
        if (!isTop) el.inert = true;
        fEl.appendChild(el);
      });
    }

    for (let col = 0; col < 7; col += 1) {
      const colEl = document.getElementById(IDS.tableau[col]);
      if (!colEl) continue;
      colEl.innerHTML = "";
      colEl.classList.toggle("is-invalid", state.invalidTarget === `tableau-${col}`);
      colEl.classList.toggle(
        "is-hint-target",
        Boolean(state.hint && state.hint.target.zone === "tableau" && state.hint.target.index === col)
      );

      const pile = state.tableau[col];
      let offset = 0;
      pile.forEach((card, idx) => {
        const isTop = idx === pile.length - 1;
        const source = { zone: "tableau", index: col, cardIndex: idx };
        const cardBtn = createCardElement(card, source, isTop, offset);
        colEl.appendChild(cardBtn);
        if (!isTop) offset += cardWidth * (card.faceUp ? UP : DOWN);
      });
      colEl.style.setProperty("--pile-extra", `${offset}px`);
    }
  }

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let deal = 0, best = 0;
  let stockSize = 0, wasteSize = 0;

  // Flies a node from an (x, y) offset to its resting place along a small arc.
  function fly(node, {x, y, turn, z, timing, done}) {
    const frames = Array.from({length:13}, (_, i) => {
      const t = i / 12, lift = Math.sin(Math.PI * t);
      return {transform:`perspective(800px) translate(${x*(1-t)}px,${y*(1-t)-12*lift}px) scale(${1+.08*lift}) rotateY(${turn(t)}deg)`};
    });
    node.style.zIndex = String(z);
    const motion = node.animate(frames, {easing:"cubic-bezier(.4,0,.2,1)", fill:"both", ...timing});
    motion.onfinish = () => {
      node.style.zIndex = "";
      node.style.backfaceVisibility = "";
      motion.cancel();
      done?.();
    };
  }

  function copyCard(el) {
    const copy = el.cloneNode(true);
    copy.removeAttribute("data-id");
    copy.inert = true;
    copy.style.pointerEvents = "none";
    copy.style.zIndex = copy.style.backfaceVisibility = "";
    return copy;
  }

  // Face down, the first card leaves on top of the pile; face up or landed, later cards go over it.
  function flyFlipped(from, to, order, motion) {
    from.style.backfaceVisibility = to.style.backfaceVisibility = "hidden";
    fly(from, {...motion, turn:t => 180 * t, z:40 - order, done:() => from.remove()});
    fly(to, {...motion, turn:t => 180 * t - 180, z:41 + order});
  }

  function renderAll() {
    const before = new Map();
    if (!reduceMotion.matches) {
      document.querySelectorAll(".card[data-id]").forEach(el =>
        before.set(el.dataset.id, {rect:el.getBoundingClientRect(), el}));
    }
    const drew = state.stock.length < stockSize && state.waste.length > wasteSize;
    const recycled = state.stock.length > 0 && !stockSize && wasteSize > 0 && !state.waste.length;
    stockSize = state.stock.length;
    wasteSize = state.waste.length;
    renderStats();
    renderBoard();
    saveGame();
    checkGameOver();
    if (!before.size) return;
    if (recycled) return flyWasteToStock(before);

    const wasteEl = document.getElementById(IDS.waste);
    const stockCard = [...before.values()].find(item => item.el.dataset.zone === "stock");
    const shown = new Set([...document.querySelectorAll(".card[data-id]")].map(el => el.dataset.id));
    // On a draw the previous fan gathers into its left slot, then the new cards cover it.
    const ghosts = !drew ? [] : [...before].filter(([id, {el}]) => el.dataset.zone === "waste" && !shown.has(id))
      .map(([, {el}]) => copyCard(el));
    let drawn = 0;
    for (const el of document.querySelectorAll(".card[data-id]")) {
      let old = before.get(el.dataset.id);
      const fromStock = drew && el.dataset.zone === "waste" && (!old || old.el.dataset.zone === "stock");
      if (fromStock) old = stockCard;
      if (!old) continue;
      const order = fromStock ? drawn++ : 0;
      const rect = el.getBoundingClientRect();
      const x = old.rect.left - rect.left, y = old.rect.top - rect.top;
      const flip = el.classList.contains("is-face-up") !== old.el.classList.contains("is-face-up");
      if (!x && !y && !flip) continue;
      const timing = {duration:flip ? 380 : 285,
        delay:fromStock ? (ghosts.length ? 110 : 0) + order * 130 : flip && !x && !y ? 115 : 0};
      if (flip) {
        const from = copyCard(old.el);
        from.style.setProperty("--stack-offset", el.style.getPropertyValue("--stack-offset"));
        from.style.left = el.style.left;
        el.parentNode.append(from);
        flyFlipped(from, el, order, {x, y, timing});
      } else fly(el, {x, y, timing, turn:() => 0, z:41});
    }
    wasteEl.prepend(...ghosts);
    ghosts.forEach(ghost => {
      ghost.classList.remove("is-selected", "is-hint");
      ghost.animate([{left:ghost.style.left}, {left:`${WASTE_FIRST_LEFT}%`}],
        {duration:240, easing:"cubic-bezier(.4,0,.2,1)", fill:"forwards"});
      setTimeout(() => ghost.remove(), 800);
    });
  }

  // New deal: the old cards drop off the screen, the new ones appear in place.
  function redeal() {
    playSound("deal", 7);
    if (reduceMotion.matches) return newDeal();
    const board = document.getElementById(IDS.board);
    const layer = document.createElement("div"); // card sizes use cqw, so it must be as wide as the board
    layer.style.cssText = `position:fixed;left:0;top:0;width:${board.clientWidth}px;z-index:60;pointer-events:none;container-type:inline-size`;
    const old = [...document.querySelectorAll("#board .card[data-id]")].map(el => ({el, rect:el.getBoundingClientRect()}));
    board.append(layer);
    const origin = layer.getBoundingClientRect();
    for (const {el, rect} of old) {
      const card = copyCard(el);
      card.style.cssText = `left:${rect.left - origin.left}px;top:${rect.top - origin.top}px;width:${rect.width}px`;
      layer.append(card);
      const spin = Math.random() * 120 - 60, drift = Math.random() * 120 - 60;
      card.animate([{transform:"none"},
        {transform:`translate(${drift}px,${innerHeight - rect.top + rect.height}px) rotate(${spin}deg)`}],
        {duration:600, delay:Math.random() * 250, easing:"cubic-bezier(.5,-.15,.9,.6)", fill:"both"});
    }
    setTimeout(() => layer.remove(), 900);

    stockSize = wasteSize = 0; // the old piles are gone: no draw or recycle animation
    newDeal();
    // Seven closed-up piles appear first, then each one spreads down its column.
    const pop = "cubic-bezier(.2,.8,.3,1)";
    IDS.tableau.forEach((id, col) => {
      const start = 500 + col * 40, spread = 1100 + col * 60, duration = spread + 380 - start;
      document.getElementById(id).querySelectorAll(".card").forEach(el => {
        const stacked = `translateY(-${el.style.getPropertyValue("--stack-offset")})`;
        el.animate([
          {opacity:0, transform:`${stacked} scale(.8)`, easing:pop},
          {opacity:1, transform:`${stacked} scale(1)`, offset:280 / duration},
          {opacity:1, transform:`${stacked} scale(1)`, offset:(spread - start) / duration, easing:"cubic-bezier(.3,0,.2,1)"},
          {opacity:1, transform:"translateY(0) scale(1)"}
        ], {duration, delay:start, fill:"backwards"});
      });
    });
    document.getElementById(IDS.stock).animate(
      [{opacity:0, transform:"scale(.8)"}, {opacity:1, transform:"none"}],
      {duration:280, delay:500 + 7 * 40, easing:pop, fill:"backwards"});
  }

  function flyWasteToStock(before) {
    const stockEl = document.getElementById(IDS.stock);
    const back = stockEl.querySelector(".card");
    const home = stockEl.getBoundingClientRect();
    // The deck stays hidden until the first card lands on it (renderBoard also clears this).
    stockEl.classList.add("is-refilling");
    [...before.values()].filter(({el}) => el.dataset.zone === "waste").reverse().forEach(({rect, el}, order) => {
      const from = copyCard(el), to = copyCard(back);
      from.style.left = "0";
      from.classList.remove("is-selected", "is-hint", "is-waste-under");
      from.classList.add("is-flying");
      to.classList.add("is-flying");
      stockEl.append(from, to);
      flyFlipped(from, to, order, {x:rect.left - home.left, y:rect.top - home.top, timing:{duration:380, delay:order * 90}});
      setTimeout(() => {
        to.remove();
        if (back.isConnected) stockEl.classList.remove("is-refilling");
      }, 390 + order * 90);
    });
  }

  function setHelpOpen(open) {
    state.helpOpen = open;
    const modal = document.getElementById(IDS.helpModal);
    if (modal) {
      modal.classList.toggle("is-open", open);
      modal.setAttribute("aria-hidden", open ? "false" : "true");
    }
  }

  function bindStaticControls() {
    const soundButton = document.getElementById("btn-sound");
    const updateSoundButton = () => {
      soundButton.setAttribute("aria-pressed", String(soundEnabled));
      document.getElementById("test-sound").disabled = !soundEnabled;
      document.getElementById("sound-status").textContent = "";
      soundButton.textContent = soundEnabled ? "Sound on" : "Sound off";
    };
    updateSoundButton();
    document.getElementById("test-sound").addEventListener("click", () => playSound("test"));
    soundButton.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      syncAudio();
      updateSoundButton();
      saveGame();
      if (soundEnabled) playSound("test");
    });
    addEventListener("resize", renderBoard);
    const stockEl = document.getElementById(IDS.stock);
    if (stockEl) {
      stockEl.addEventListener("click", () => handleStockClick());
    }

    for (let f = 0; f < 4; f += 1) {
      const fEl = document.getElementById(IDS.foundations[f]);
      if (!fEl) continue;
      attachDropTarget(fEl, { zone: "foundation", index: f });
      fEl.addEventListener("click", () => {
        if (state.selected) {
          executeMove(state.selected, { zone: "foundation", index: f });
        }
      });
    }

    for (let col = 0; col < 7; col += 1) {
      const colEl = document.getElementById(IDS.tableau[col]);
      if (!colEl) continue;
      attachDropTarget(colEl, { zone: "tableau", index: col });
      colEl.addEventListener("click", () => {
        if (state.selected) {
          executeMove(state.selected, { zone: "tableau", index: col });
        } else {
          triggerInvalid(`tableau-${col}`, "Only a king can fill an empty column.");
        }
      });
    }

    const undoBtn = document.getElementById(IDS.undoBtn);
    if (undoBtn) undoBtn.addEventListener("click", () => undoMove());

    const hintBtn = document.getElementById(IDS.hintBtn);
    if (hintBtn) hintBtn.addEventListener("click", () => showHint());

    const newDealBtn = document.getElementById(IDS.newDealBtn);
    const confirmDeal = document.getElementById("confirm-deal");
    if (newDealBtn) newDealBtn.addEventListener("click", () => {
      confirmDeal.returnValue = "";
      confirmDeal.showModal();
    });
    confirmDeal.addEventListener("close", () => {
      if (confirmDeal.returnValue === "deal") redeal();
    });

    const gameOver = document.getElementById("game-over");
    gameOver.addEventListener("close", () => {
      if (gameOver.returnValue === "deal") redeal();
      if (gameOver.returnValue === "undo") undoMove();
    });

    const helpBtn = document.getElementById(IDS.helpBtn);
    if (helpBtn) helpBtn.addEventListener("click", () => setHelpOpen(true));

    const helpClose = document.getElementById(IDS.helpClose);
    if (helpClose) helpClose.addEventListener("click", () => setHelpOpen(false));

    const helpModal = document.getElementById(IDS.helpModal);
    if (helpModal) {
      helpModal.addEventListener("click", (ev) => {
        if (ev.target === helpModal) setHelpOpen(false);
      });
    }

    const winNewDeal = document.getElementById(IDS.winNewDeal);
    if (winNewDeal) {
      winNewDeal.addEventListener("click", () => {
        const winModal = document.getElementById(IDS.winModal);
        if (winModal) {
          winModal.classList.remove("is-open");
          winModal.setAttribute("aria-hidden", "true");
        }
        redeal();
      });
    }

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        if (state.helpOpen) {
          setHelpOpen(false);
        } else if (state.selected || state.hint) {
          state.selected = null;
          state.hint = null;
          setStatus("Selection cleared.");
          renderBoard();
        }
      }
    });
  }

  async function init() {
    let saved = null;
    if (youtube) {
      platformAudioEnabled = youtube.system.isAudioEnabled();
      youtube.system.onAudioEnabledChange(enabled => {
        // Outside YouTube the SDK reports false on load, which would mute the web demo.
        platformAudioEnabled = enabled || !youtube.IN_PLAYABLES_ENV;
        syncAudio();
      });
      youtube.system.onPause(pauseFromYouTube);
      youtube.system.onResume(resumeFromYouTube);
      youtube.game.firstFrameReady();
      try {
        const data = await youtube.game.loadData();
        saved = data ? JSON.parse(data) : null;
        cloudLoaded = true;
      } catch (error) {
        console.warn("Could not load game progress. Cloud writes are disabled for this session.", error);
      }
    }
    best = Number.isFinite(saved?.best) ? saved.best : 0;
    soundEnabled = saved?.soundEnabled !== false;
    bindStaticControls();
    document.getElementById("palette").onclick = () => {
      document.body.dataset.theme = ({blue:"purple",purple:"green"})[document.body.dataset.theme] || "blue";
      saveGame();
    };
    if (!loadGame(saved?.game)) newDeal();
    const board = document.getElementById("board");
    let boardSize = "";
    // Sizing the cards can itself shift the layout, so repeat until the board stops changing.
    new ResizeObserver(() => {
      const size = `${board.clientWidth}x${board.clientHeight}`;
      if (size !== boardSize) { boardSize = size; renderBoard(); }
    }).observe(board);
    youtube?.game.gameReady();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
