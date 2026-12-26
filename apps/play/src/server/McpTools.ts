import { dayEndsAt } from "@wordlex/domain/day";
import { guessBudget, LANGUAGE_NAMES, type Track, TRACKS, trackLabel } from "@wordlex/domain/track";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import { Cookies, HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { Api, Board } from "#api/Api";
import { shareText } from "#game/share";
import { AssistantKeys } from "#server/AssistantKeys";
import { cookieName } from "#server/GameTokens";
import { InProcessHttpClient } from "#server/InProcessHttpClient";
import { AppUrl } from "#server/Settings";

/*
  What an assistant can do for its Player (ADR 0033). Every tool asks this app's own `/api/*`, as an
  anonymous browser would, so no rule of a Game is written a second time.

  An assistant reads every description here, and repeats it to a Player. Use the words of CONTEXT.md.
*/

const trackId = ({ language, length }: Track) => `${language}-${length}`;
const TrackId = Schema.Literals(TRACKS.map(trackId)).annotate({
  description: "A language and a word length, such as en-5 or su-7. get_today lists them.",
});

const AssistantBoard = Schema.Struct({ ...Board.fields, guesses_left: Schema.Int });

const forAssistant = (board: Board, track: Track) => ({
  ...board,
  guesses_left: board.status === "playing" ? guessBudget(track.length) - board.guesses.length : 0,
});

/** Something the assistant can put right. Its message is the whole answer. */
class Refused extends Schema.TaggedError<Refused>()("Refused", { message: Schema.String }) {}

const refuse = (message: string) => Effect.fail(Refused.make({ message }));

const isRefused = Schema.is(Refused);

/** No assistant can act on another failure. MCP answers "internal error", and the log has the reason. */
const orDefect = <A, E, R>(tool: Effect.Effect<A, E | Refused, R>) =>
  Effect.catchIf(tool, (error): error is Exclude<E, Refused> => !isRefused(error), Effect.die);

const GetToday = Tool.make("get_today", {
  description:
    "Lists the Tracks open this WordleX Day, and gives the start_key that start_game needs. Call it once, before the Player's first Game.",
  success: Schema.Struct({
    day: Schema.String.annotate({ description: "The WordleX Day. It begins at 00:00 WIB." }),
    day_ends_at: Schema.String.annotate({
      description: "When every Track gets a new Answer. A Game left unfinished is Abandoned.",
    }),
    start_key: Schema.String.annotate({
      description: "Private to this Player. Use the same one for every start_game.",
    }),
    tracks: Schema.Array(
      Schema.Struct({
        track: TrackId,
        language: Schema.String,
        letters: Schema.Int,
        guesses: Schema.Int.annotate({ description: "How many Guesses a Game has." }),
      }),
    ),
  }),
})
  .annotate(Tool.Title, "See today's Tracks")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.OpenWorld, false);

const StartGame = Tool.make("start_game", {
  description:
    "Starts the Player's Game on one Track. Returns `game`, which every send_guess of that Game needs. If no answer arrives, call it again with the same start_key. That never starts a second Game.",
  parameters: Schema.Struct({
    track: TrackId,
    start_key: Schema.String.annotate({
      description: "The start_key from get_today, copied exactly. One you make up is refused.",
    }),
  }),
  success: Schema.Struct({
    game: Schema.String.annotate({
      description: "Names this Game. Private to this Player, so do not post it.",
    }),
    board: AssistantBoard,
  }),
  failure: Refused,
})
  .annotate(Tool.Title, "Start a Game")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const SendGuess = Tool.make("send_guess", {
  description:
    "Sends one Guess and returns the board with its Marks. If no answer arrives, send the same word again. A word is counted once in a Game, however often it is sent.",
  parameters: Schema.Struct({
    game: Schema.String.annotate({ description: "The `game` from start_game, copied exactly." }),
    word: Schema.String.check(Schema.isMaxLength(32)).annotate({
      description: "A word in the Track's language, with exactly the Track's number of letters.",
    }),
  }),
  success: Schema.Struct({
    outcome: Schema.Literals(["scored", "unknown_word", "game_over"]).annotate({
      description:
        "scored: the word is on the board. unknown_word: it is not in our Dictionary, and no Guess was spent. game_over: the Game had already ended, and nothing was sent.",
    }),
    board: AssistantBoard,
    share: Schema.optionalKey(
      Schema.String.annotate({
        description:
          "The result to post, once the Game is over. It holds no letters, so it spoils nothing. Post it exactly as it is.",
      }),
    ),
  }),
  failure: Refused,
})
  .annotate(Tool.Title, "Send a Guess")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const AssistantToolkit = Toolkit.make(GetToday, StartGame, SendGuess);

/** What `game` holds: the Track, and the signed Game token of ADR 0022 that its cookie would hold. */
const GAME = /^([a-z]{2}-\d)\.(([0-9a-f-]{36})\.[\w-]+)$/;

const readGame = (game: string) => {
  const [, id, token, gameId] = GAME.exec(game) ?? [];
  const track = TRACKS.find((it) => trackId(it) === id);
  return track && token && gameId ? { track, token, gameId } : undefined;
};

const ended = (board: Board, track: Track) =>
  board.status === "playing" ? {} : { share: shareText(board, track) };

const Handlers = AssistantToolkit.toLayer(
  Effect.gen(function* () {
    const keys = yield* AssistantKeys;
    const http = yield* HttpClient.HttpClient;
    const { origin } = yield* AppUrl;

    /**
     * The API, as a browser with at most one Game token. It never sends a session, so an assistant
     * cannot reach an Account.
     */
    const api = (cookie = "") =>
      HttpApiClient.makeWith(Api, {
        httpClient: HttpClient.mapRequest(http, HttpClientRequest.setHeaders({ origin, cookie })),
      });

    return AssistantToolkit.of({
      get_today: Effect.fn("get_today")(function* () {
        const client = yield* api();
        const { data } = yield* client.daily.today({}).pipe(Effect.orDie);
        return {
          day: data.day,
          day_ends_at: dayEndsAt(data.day).toISOString(),
          start_key: yield* keys.mint,
          tracks: data.tracks
            .filter(({ available }) => available)
            .map((track) => ({
              track: trackId(track),
              language: LANGUAGE_NAMES[track.language],
              letters: track.length,
              guesses: guessBudget(track.length),
            })),
        };
      }),

      start_game: Effect.fn("start_game")(function* ({ track: id, start_key }) {
        const track = TRACKS.find((it) => trackId(it) === id);
        if (!track) return yield* Effect.die(`the schema let through the Track ${id}`);
        const key = yield* keys.read(start_key);
        if (key === undefined) {
          return yield* refuse("This start_key is not one of ours. Call get_today to get one.");
        }
        const client = yield* api();
        const [{ data }, response] = yield* client.game
          .start({
            headers: { "idempotency-key": key },
            payload: track,
            responseMode: "decoded-and-response",
          })
          .pipe(
            Effect.catchTags({
              IDEMPOTENCY_KEY_REUSED: () =>
                refuse(
                  `This Player already has a Game on ${trackLabel(track)} today, with Guesses in it. Go on with the \`game\` that start_game returned for it.`,
                ),
              TRACK_UNAVAILABLE: () =>
                refuse(
                  `${trackLabel(track)} is not open today. get_today lists the Tracks that are.`,
                ),
            }),
            orDefect,
          );
        const token = yield* Effect.fromOption(
          Cookies.getValue(response.cookies, cookieName(track)),
        ).pipe(Effect.orDie);
        return { game: `${id}.${token}`, board: forAssistant(data.game, track) };
      }),

      send_guess: Effect.fn("send_guess")(function* ({ game, word }) {
        const held = readGame(game);
        if (!held) {
          return yield* refuse("This is not a `game` that start_game returned. Copy it exactly.");
        }
        const { track, token, gameId } = held;
        const client = yield* api(`${cookieName(track)}=${token}`);
        return yield* client.game
          .guess({
            headers: { "idempotency-key": yield* keys.forGuess(gameId, word) },
            payload: { ...track, word },
          })
          .pipe(
            Effect.map(({ data }) => ({
              outcome: data.outcome,
              board: forAssistant(data.game, track),
              ...ended(data.game, track),
            })),
            Effect.catchTags({
              GAME_OVER: ({ game: board }) =>
                Effect.succeed({
                  outcome: "game_over" as const,
                  board: forAssistant(board, track),
                  ...ended(board, track),
                }),
              MALFORMED_WORD: () =>
                refuse(
                  `A Guess on this Track is ${track.length} letters of a-z. No Guess was spent.`,
                ),
              NO_GAME_TOKEN: () =>
                refuse(
                  "This `game` has no Game today. A Game ends with its WordleX Day, at 00:00 WIB. To play today's Daily, call start_game.",
                ),
            }),
            orDefect,
          );
      }),
    });
  }),
);

export const McpTools = McpServer.toolkit(AssistantToolkit).pipe(
  Layer.provide(Handlers),
  Layer.provide([AssistantKeys.layer, InProcessHttpClient]),
);
