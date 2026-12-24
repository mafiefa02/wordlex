// Pass this whole file as the expression of one `preview_evaluate` after each page load. It puts
// `play` on the window, for the calls after it. SKILL.md has examples.
window.play = {
  sleep: (ms) =>
    new Promise((done) => {
      setTimeout(done, ms);
    }),

  until: async (check, ms = 8000) => {
    const end = Date.now() + ms;
    while (!check()) {
      if (Date.now() > end) throw new Error(`Timed out: ${check}`);
      // oxlint-disable-next-line no-await-in-loop -- polls the page
      await window.play.sleep(30);
    }
  },

  button: (name) =>
    [...document.querySelectorAll("button")].find(
      (it) => (it.getAttribute("aria-label") ?? it.textContent).trim() === name,
    ),

  press: (key) =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    ),

  /** A mouse click. A plain `.click()` counts as the keyboard, which moves focus differently. */
  click: (element) =>
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })),

  /** Opens a Track by the name on its pill. */
  track: (name) =>
    window.play.click([...document.querySelectorAll("nav a")].find((a) => a.textContent === name)),

  ready: () =>
    window.play.until(() => document.querySelector("[data-next], [data-mark], [role=alert]")),

  marks: () => document.querySelectorAll("[aria-label=Board] [data-mark]").length,

  /** Types a word, sends it, and waits for the row to turn or the word to be refused. */
  guess: async (word) => {
    const { marks, press, sleep, until } = window.play;
    const before = marks();
    for (const letter of word) press(letter);
    await sleep(60);
    press("Enter");
    await until(() => marks() > before || document.querySelector("output"));
    await sleep(1200);
  },

  result: async () => {
    await window.play.until(() => document.querySelector("section[aria-label=Result]"));
    await window.play.still();
  },

  /** Waits for motion to end. Fails in a tab that draws no frames, where nothing ever does. */
  still: async () => {
    const { sleep, until } = window.play;
    const frame = new Promise((drawn) => {
      requestAnimationFrame(() => drawn(true));
    });
    if (!(await Promise.race([frame, sleep(1000)]))) throw new Error("This tab draws no frames.");
    await until(() => document.getAnimations().every((it) => it.playState === "finished"));
  },

  /** What the page says, without a screenshot. */
  read: () => ({
    track: [...document.querySelectorAll("nav [aria-current]")].map((a) => a.textContent),
    rows: [...document.querySelectorAll("[aria-label=Board] > div")].map((row) =>
      [...row.children].map((it) => it.textContent + (it.dataset.mark?.[0] ?? "")).join(" "),
    ),
    alert: document.querySelector("[role=alert]")?.textContent,
    note: document.querySelector("output")?.textContent,
    result: document.querySelector("section[aria-label=Result]")?.textContent,
    dialog: document.querySelector("[role=dialog]")?.textContent,
    focus: document.activeElement?.textContent.trim().slice(0, 30),
    saved: Object.values(localStorage),
  }),
};
