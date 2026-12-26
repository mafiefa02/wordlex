import { wordlexDay } from "@wordlex/domain/day";
import { Effect, Fiber, Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Board as BoardSchema, Today, Track } from "#api/Api";
import { SIDEBAR_QUERY } from "#breakpoints";
import { buttonClass } from "#components/buttonClass";
import { GetToday } from "#today/GetToday";
import { withBoard } from "#today/standing";
import { Board } from "./Board.ts";
import {
  deleteLetter,
  Draft,
  emptyDraft,
  hasNoLetters,
  moveRing,
  ringFirstGap,
  ringOf,
  ringTile,
  skipTile,
  typeLetter,
  wordOf,
} from "./Draft.ts";
import { GetBoard } from "./GetBoard.ts";
import { Guesses } from "./Guesses.ts";
import { Keyboard } from "./Keyboard.ts";
import { ResultSheet } from "./ResultSheet.ts";
import { TROUBLE, TroubleReason } from "./Trouble.ts";

/* How long the board's motion takes, in milliseconds. These mirror `styles.css`. */
const STAGGER = 75;
const TURN = 420;
const HOP = 480;
const SHAKE = 380;

/** Long enough to read a short line, and gone before the next one. */
const NOTE = 1600;

export const GameMessage = UiSchema.TaggedEnum({
  PressedLetter: { letter: Schema.String },
  PressedDelete: {},
  PressedSpace: {},
  PressedArrow: { by: Schema.Literals([-1, 1]) },
  PressedTile: { column: Schema.Int },
  /** `day` is the WordleX Day at the press, which the board on screen may not belong to. */
  PressedEnter: { day: Schema.String },
  PressedEscape: {},
  ClickedTryAgain: {},
  ClickedSeeResult: {},
  RequestedCloseResultSheet: {},
  FailedGetBoard: {},
  ChangedReducedMotion: { reduced: Schema.Boolean },
  ChangedWide: { wide: Schema.Boolean },
  ScoredGuess: { game: BoardSchema },
  RefusedUnknownWord: { game: BoardSchema },
  FoundGameOver: { game: BoardSchema },
  /** No answer came. The Guess may have landed all the same. */
  LostGuess: {},
  FailedGuess: { reason: TroubleReason },
  CompletedReveal: {},
  CompletedHop: {},
  CompletedShake: {},
  CompletedWaitBeforeSheet: {},
  CompletedWaitWithNote: {},
});

export const GameEvents = UiSchema.TaggedEnum({
  /** A scored row began to turn, or has turned. Until it has, the page must not give the end away. */
  ToggledTurning: { turning: Schema.Boolean },
});

/**
 * Sends the row that was typed.
 *
 * It outlives this screen. A Player who opens another Track while a Guess is out still spent that
 * Guess, so the request runs to its end. Then what it changed is read again: the list of Tracks,
 * and the board if they are back by then.
 */
export class SendGuess extends Command.Service<SendGuess>()("play/SendGuess", {
  args: { track: Track, word: Schema.String, day: Schema.String },
  success: GameMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const guesses = yield* Guesses;
      const visit = yield* Effect.scope;
      return Effect.fnUntraced(function* ({ day, track, word }) {
        const sent = yield* Effect.forkIn(guesses.send({ ...track, day, word }), visit);
        const readAgain = Fiber.await(sent).pipe(
          Effect.andThen(GetBoard.invalidate(track)),
          Effect.andThen(GetToday.invalidate()),
          Effect.forkIn(visit),
        );
        return yield* Fiber.join(sent).pipe(
          Effect.onInterrupt(() => readAgain),
          Effect.map((submitted) =>
            submitted.outcome === "scored"
              ? GameMessage.ScoredGuess({ game: submitted.game })
              : GameMessage.RefusedUnknownWord({ game: submitted.game }),
          ),
          Effect.catchTags({
            GAME_OVER: ({ game }) => Effect.succeed(GameMessage.FoundGameOver({ game })),
            Trouble: ({ reason }) =>
              Effect.succeed(
                reason === "Unreachable"
                  ? GameMessage.LostGuess()
                  : GameMessage.FailedGuess({ reason }),
              ),
          }),
        );
      });
    }),
  );
}

/**
 * Makes the board that came back with a Guess the one that `GetBoard` holds, and puts its Track
 * right in `GetToday`. A read that was still out is started again, so it cannot put the state from
 * before the Guess back. `GetToday` is also read again when it has no answer of that WordleX Day.
 *
 * It is apart from `SendGuess` because the entries a Command declares are read again whenever it
 * ends without a board, and this one is never read on its own (ADR 0031).
 */
export class KeepBoard extends Command.Service<KeepBoard>()("play/KeepBoard", {
  args: { track: Track, game: BoardSchema },
  success: Schema.NullOr(Today),
  invalidates: ({ track }) => [GetBoard.entry(track), GetToday.entry({})],
  writes: (today, { game, track }) => [
    GetBoard.set(track, game),
    ...(today === null ? [] : [GetToday.set({}, today)]),
  ],
}) {
  static readonly layer = this.toLayer(({ game, track }) =>
    Effect.map(GetToday.peek({}), (result) =>
      AsyncResult.value(result).pipe(
        Option.filter(({ day }) => day === game.day),
        Option.map((today) => withBoard(today, track, game)),
        Option.getOrNull,
      ),
    ),
  );
}

/** The Player's own "Try again", and the only read that an open board makes. */
export const ReadBoardAgain = Command.make(
  "play/ReadBoardAgain",
  { args: { track: Track } },
  ({ track }) => GetBoard.invalidate(track).pipe(Effect.as(Component.noop)),
);

const wait = (name: string, done: typeof GameMessage.Type) =>
  Command.make(name, { args: { millis: Schema.Int } }, ({ millis }) =>
    Effect.as(Effect.sleep(millis), done),
  );

export const WaitForReveal = wait("play/WaitForReveal", GameMessage.CompletedReveal());
export const WaitForHop = wait("play/WaitForHop", GameMessage.CompletedHop());
export const WaitForShake = wait("play/WaitForShake", GameMessage.CompletedShake());
export const WaitBeforeSheet = wait("play/WaitBeforeSheet", GameMessage.CompletedWaitBeforeSheet());

/** A second note starts the count again instead of inheriting what is left of the first one's. */
export const WaitWithNote = Command.make("play/WaitWithNote", { mode: "switch" }, () =>
  Effect.as(Effect.sleep(NOTE), GameMessage.CompletedWaitWithNote()),
);

/** What the row that takes the next Guess is doing. */
export const Row = UiSchema.TaggedEnum({
  Typing: {},
  /** The Guess is with the server. */
  Sent: {},
  /** The Guess went out and no answer came back, so Enter sends the same one again. */
  Unanswered: {},
  /** The Guess at `index` is turning. The keyboard has not seen it yet. */
  Turning: { index: Schema.Int },
});

const GameDef = Html.component({
  name: "Game",
  props: Schema.Struct({
    track: Track,
    /** The Track that the result offers, or null when none is left or nobody knows. */
    next: Schema.NullOr(Track),
    /** A popup of the page is open, and owns every key while it is. */
    popupOpen: Schema.Boolean,
  }),
  model: Schema.Struct({
    draft: Draft,
    row: Row,
    hopping: Schema.Boolean,
    shaking: Schema.Boolean,
    /** Never true while `wide`: there the result stands where the keyboard was. */
    sheet: Schema.Boolean,
    note: Schema.NullOr(Schema.Struct({ text: Schema.String, id: Schema.Int })),
    /** How often the board could not be read, so that a screen reader hears each time. */
    failures: Schema.Int,
    reducedMotion: Schema.Boolean,
    /** The page is wide enough for its sidebar. */
    wide: Schema.Boolean,
  }),
  message: GameMessage,
  events: GameEvents,
  queries: {
    board: {
      query: GetBoard,
      args: ({ props }) => props.track,
      onChange: (result) =>
        AsyncResult.isFailure(result) && !result.waiting ? GameMessage.FailedGetBoard() : undefined,
    },
  },
});

/** The last board the server sent. A read that failed behind it does not take it away. */
const boardIn = (result: AsyncResult.AsyncResult<BoardSchema, unknown>) =>
  Option.getOrUndefined(AsyncResult.value(result));

/** Shows the result. A wide page shows it by itself, so it has no sheet to open. */
const openedSheet = GameDef.update(($) => $.evolve({ sheet: !$.model.wide }));

const say = (text: string) =>
  GameDef.update(($) =>
    $.evolve({ note: (note) => ({ text, id: (note?.id ?? 0) + 1 }) }).run(WaitWithNote.make()),
  );

/** A note stands under the board, which the sheet covers. One that came meanwhile is said now. */
const closedSheet = GameDef.update(($) => {
  const closed = $.evolve({ sheet: false });
  return $.model.sheet && $.model.note !== null ? closed.run(WaitWithNote.make()) : closed;
});

/** Says no to a word. It spends no row, so the row shakes and stays. */
const refuse = (text: string) =>
  GameDef.update(($) => {
    const said = $.combine(say(text));
    return $.model.shaking
      ? said
      : said.evolve({ shaking: true }).run(WaitForShake.make({ millis: SHAKE }));
  });

const keep = (game: BoardSchema) =>
  GameDef.update(($) =>
    $.run(Command.map(KeepBoard.make({ track: $.props.track, game }), () => Component.noop)),
  );

/** What a finished Game does once its last row has turned. */
const finish = ({ status }: BoardSchema) =>
  GameDef.update(($) => {
    if (status === "playing") return $.model;
    const { reducedMotion } = $.model;
    const opened = $.run(
      WaitBeforeSheet.make({ millis: reducedMotion ? 0 : status === "won" ? 380 : 120 }),
    );
    return status === "won" && !reducedMotion
      ? opened
          .evolve({ hopping: true })
          .run(WaitForHop.make({ millis: ($.props.track.length - 1) * STAGGER + HOP }))
      : opened;
  });

/** The board, when it takes a key right now. */
const openBoard = ($: {
  readonly model: { readonly row: typeof Row.Type };
  readonly queries: { readonly board: AsyncResult.AsyncResult<BoardSchema, unknown> };
}) => {
  const board = boardIn($.queries.board);
  return board?.status === "playing" && Row.isAnyOf(["Typing", "Unanswered"])($.model.row)
    ? board
    : undefined;
};

/** Changes the row. A lost Guess keeps its message until the word it speaks of is another one. */
const editRow = (edit: (draft: typeof Draft.Type) => typeof Draft.Type) =>
  GameDef.update(($) => {
    if (openBoard($) === undefined) return $.model;
    const draft = edit($.model.draft);
    const isSameWord = wordOf(draft) === wordOf($.model.draft);
    return $.evolve({ draft, row: isSameWord ? $.model.row : Row.Typing() });
  });

const pressedEnter = GameDef.update("PressedEnter", ($, { day }) => {
  const board = openBoard($);
  const { track } = $.props;
  const { draft } = $.model;
  const word = wordOf(draft);
  if (board === undefined) return $.model;
  if (board.day !== day) return $.combine(refuse(TROUBLE.BoardExpired));
  if (word === null) {
    return $.combine(refuse("Not enough letters.")).evolve({ draft: ringFirstGap(draft) });
  }
  // A refusal of the last word would read as one of this.
  return $.evolve({ row: Row.Sent(), note: null }).run(
    SendGuess.make({ track, word, day: board.day }),
  );
});

const emptyRow = GameDef.update(($) =>
  $.evolve({ row: Row.Typing(), draft: emptyDraft($.props.track.length) }),
);

const scoredGuess = GameDef.update("ScoredGuess", ($, { game }) => {
  return $.model.reducedMotion
    ? $.combine(keep(game), emptyRow, finish(game))
    : $.combine(keep(game), emptyRow)
        .evolve({ row: Row.Turning({ index: game.guesses.length - 1 }) })
        .run(WaitForReveal.make({ millis: ($.props.track.length - 1) * STAGGER + TURN }))
        .emit(GameEvents.ToggledTurning({ turning: true }));
});

const showRow = GameDef.update(($) => $.evolve({ row: Row.Typing() }));

const completedReveal = GameDef.update("CompletedReveal", ($) => {
  const board = boardIn($.queries.board);
  return (board === undefined ? $.combine(showRow) : $.combine(showRow, finish(board))).emit(
    GameEvents.ToggledTurning({ turning: false }),
  );
});

/*
  A focused button or link owns its own Enter and Space. Without this, tabbing to a key on the
  screen and pressing it would send the row as well as type the letter. The event's payload does
  not say what has focus, so the document is asked.
*/
const isControlFocused = () => globalThis.document?.activeElement?.closest("a, button") != null;

const pressedKey = (key: string) => {
  switch (key) {
    case "Enter":
      return GameMessage.PressedEnter({ day: wordlexDay() });
    case "Delete":
      return GameMessage.PressedDelete();
    case "Space":
      return GameMessage.PressedSpace();
    default:
      return GameMessage.PressedLetter({ letter: key });
  }
};

const view = GameDef.view((h, model) => {
  const { next, track } = h.props;
  const result = h.queries.board;
  const board = boardIn(result);
  const trouble =
    board === undefined ? Option.getOrUndefined(AsyncResult.error(result)) : undefined;
  const ready = board !== undefined;
  const guesses = board?.guesses ?? [];
  const over = ready && board.status !== "playing";
  const turning = Row.is("Turning")(model.row) ? model.row.index : null;
  const inPlace = model.wide && over && turning === null && !model.hopping;

  const problem =
    trouble &&
    h.div
      .class(
        "absolute -inset-x-3 top-1/2 grid -translate-y-1/2 justify-items-center gap-3 text-center",
      )
      .children(
        // The message alone is the alert. The button beside it changes its label while it reads,
        // and an alert around both would say everything again each time.
        h.p
          .key(`failure-${model.failures}`)
          .attr("role", "alert")
          .class("text-[15px] font-medium")
          .children(TROUBLE[trouble.reason]),
        // A Track with no words has nothing to try again. The way out is another Track.
        trouble.reason === "TrackUnavailable"
          ? h.p.class("text-base text-muted-foreground").children("Pick another word.")
          : h.button
              .attrs({ type: "button", "aria-disabled": result.waiting ? "true" : "false" })
              .class(buttonClass("neutral"), result.waiting && "text-muted-foreground")
              .on("click", GameMessage.ClickedTryAgain())
              .children(result.waiting ? "Trying…" : "Try again"),
      );

  const typingHint = () => {
    if (!ready || over || !hasNoLetters(model.draft)) return false;
    if (guesses.length === 0) return "Type to start.";
    return (
      guesses.length === 1 && turning === null && ringOf(model.draft) === 0 && "Space skips a Tile."
    );
  };

  const hint =
    Row.is("Unanswered")(model.row) && !over
      ? h.span
          .attr("role", "alert")
          .children(
            h.span.class("font-medium text-foreground").children("Could not send that guess."),
            " Press Enter to try again.",
          )
      : over && !model.sheet && !model.wide
        ? h.button
            .attr("type", "button")
            .class(buttonClass("neutral"))
            .on("click", GameMessage.ClickedSeeResult())
            .children("See result")
        : typingHint();

  /*
    Always two lines of room, because the longest message needs both on a phone, and the board must
    not jump when one comes. `--chrome` in `Board.ts` counts this strip.
  */
  const strip = h.div
    .class("grid h-10 place-items-center text-center text-base leading-5 text-muted-foreground")
    .children(
      // Always there, because a screen reader hears what changes inside it, not that it arrived.
      h.output
        .class("font-medium text-foreground empty:hidden")
        .children(
          model.note !== null && h.span.key(`note-${model.note.id}`).children(model.note.text),
        ),
      model.note === null && hint,
    );

  return h.div
    .class("relative flex min-h-0 min-w-0 flex-col overflow-clip [grid-area:game]")
    .children(
      // The sheet is outside the blurred half, so a finished board can be screenshotted without its
      // letters, while the list of Tracks stays sharp and usable.
      h.div
        .class("flex min-h-0 flex-1 flex-col", model.sheet && "blur-[6px]")
        .attr("inert", model.sheet ? "" : undefined)
        .children(
          h.main
            .class(
              "grid min-h-0 flex-1 [place-content:safe_center] justify-items-center gap-3 overflow-y-auto px-4 pt-2 pb-1",
            )
            .children(
              Board(h, {
                length: track.length,
                guesses,
                draft: model.draft,
                revealing: turning,
                hopping: model.hopping,
                shaking: model.shaking,
                pending: Row.is("Sent")(model.row),
                over,
                ready,
                interrupted: trouble !== undefined,
                onPressTile: (column) => GameMessage.PressedTile({ column }),
              }).children(problem),
              strip,
            ),
          inPlace
            ? ResultSheet(h, {
                props: { board, track, next, look: "inPlace" },
                onEmit: { RequestedClose: () => GameMessage.RequestedCloseResultSheet() },
              })
            : Keyboard(h, {
                guesses: turning === null ? guesses : guesses.slice(0, turning),
                ready,
                onPress: pressedKey,
              }),
        ),
      model.sheet &&
        h.div
          .attr("aria-hidden", "true")
          .class("motion-safe:animate-scrim-in absolute inset-0 bg-background/45"),
      model.sheet &&
        board !== undefined &&
        ResultSheet(h, {
          props: { board, track, next, look: "sheet" },
          onEmit: { RequestedClose: () => GameMessage.RequestedCloseResultSheet() },
        }),
    );
});

/**
 * One Track's Game, from the first letter to the result sheet. Give it the Track as its key, so
 * that another Track is a new screen.
 *
 * The board is always the server's, and `GetBoard` holds it. The Model holds only what the server
 * does not know: what is typed, which row is turning, whether the sheet is up.
 */
export const Game = GameDef.make({
  init: ($) => ({
    draft: emptyDraft($.props.track.length),
    row: Row.Typing(),
    hopping: false,
    shaking: false,
    sheet: false,
    note: null,
    failures: 0,
    reducedMotion: false,
    // Asked here too, or a finished Game shows its keyboard for a frame before the result.
    wide: globalThis.matchMedia?.(SIDEBAR_QUERY).matches ?? false,
  }),
  update: {
    PressedLetter: ($, { letter }) => $.combine(editRow((draft) => typeLetter(draft, letter))),
    PressedDelete: editRow(deleteLetter),
    PressedSpace: editRow(skipTile),
    PressedArrow: ($, { by }) => $.combine(editRow((draft) => moveRing(draft, by))),
    PressedTile: ($, { column }) => $.combine(editRow((draft) => ringTile(draft, column))),
    PressedEnter: pressedEnter,
    PressedEscape: closedSheet,
    // The button stays enabled while it reads: a disabled one would lose focus in mid-press.
    ClickedTryAgain: ($) =>
      $.queries.board.waiting ? $.model : $.run(ReadBoardAgain.make({ track: $.props.track })),
    ClickedSeeResult: openedSheet,
    RequestedCloseResultSheet: closedSheet,
    FailedGetBoard: ($) => $.evolve({ failures: (failures) => failures + 1 }),
    ChangedReducedMotion: ($, { reduced }) => $.evolve({ reducedMotion: reduced }),
    ChangedWide: ($, { wide }) =>
      wide ? $.combine(closedSheet).evolve({ wide }) : $.evolve({ wide }),
    ScoredGuess: scoredGuess,
    // Our Dictionary is missing a word, and the API has written it down (ADR 0009).
    RefusedUnknownWord: ($, { game }) =>
      $.combine(keep(game), refuse("Not in our dictionary yet. We noted it.")).evolve({
        row: Row.Typing(),
      }),
    FoundGameOver: ($, { game }) => $.combine(keep(game), emptyRow, openedSheet),
    LostGuess: ($) => $.evolve({ row: Row.Unanswered() }),
    FailedGuess: ($, { reason }) => $.combine(say(TROUBLE[reason])).evolve({ row: Row.Typing() }),
    CompletedReveal: completedReveal,
    CompletedHop: ($) => $.evolve({ hopping: false }),
    CompletedShake: ($) => $.evolve({ shaking: false }),
    CompletedWaitBeforeSheet: openedSheet,
    CompletedWaitWithNote: ($) => ($.model.sheet ? $.model : $.evolve({ note: null })),
  },
  subscriptions: ({ model, props, queries }) => [
    HtmlSubscription.onMediaQuery("(prefers-reduced-motion: reduce)", (reduced) =>
      GameMessage.ChangedReducedMotion({ reduced }),
    ),
    HtmlSubscription.onMediaQuery(SIDEBAR_QUERY, (wide) => GameMessage.ChangedWide({ wide })),
    // Every message here cancels the key's default, so a key that does nothing must return none.
    HtmlSubscription.onDocument(
      "keydown",
      ({ alt, ctrl, defaultPrevented, key, meta }) => {
        if (props.popupOpen || defaultPrevented || alt || ctrl || meta) return undefined;
        if (key === "Escape") return model.sheet ? GameMessage.PressedEscape() : undefined;
        if (key === "Backspace") return GameMessage.PressedDelete();
        if (key === "Enter" && !isControlFocused()) return pressedKey("Enter");
        if (/^[a-z]$/i.test(key)) return GameMessage.PressedLetter({ letter: key.toUpperCase() });
        if (boardIn(queries.board)?.status !== "playing") return undefined;
        if (key === "ArrowLeft") return GameMessage.PressedArrow({ by: -1 });
        if (key === "ArrowRight") return GameMessage.PressedArrow({ by: 1 });
        return key === " " && !isControlFocused() ? GameMessage.PressedSpace() : undefined;
      },
      { preventDefault: true },
    ),
  ],
  view,
});

/** What a Game runs. The root provides it, because a Guess outlives the screen it was sent from. */
export const GameLayer = Layer.mergeAll(
  GetBoard.layer,
  KeepBoard.layer,
  SendGuess.layer.pipe(Layer.provide(Guesses.layer)),
);
