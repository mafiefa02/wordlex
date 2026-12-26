import {
  ByteSize,
  Context,
  Deferred,
  Effect,
  Layer,
  Option,
  Schema,
  Sink,
  Stdio,
  Stream,
} from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { McpTools } from "#server/McpTools";

const SERVER = {
  name: "wordlex",
  version: "1.0.0",
  description: "Play today's Dailies of WordleX, a word game in five languages.",
  websiteUrl: "https://wordlex.afiefabd.com",
  instructions: `WordleX is a daily word game in English, Bahasa Indonesia, Basa Sunda, Basa Jawa and Afrikaans. A Track is a language with a word length. Each Track has one Answer per WordleX Day, the same for every Player.

To play: call get_today once, let the Player choose a Track, call start_game, then call send_guess for each Guess. A Player has one Game per Track per WordleX Day.

Each Guess comes back with one Mark per letter. exact: the letter is in the Answer, in this place. present: it is in the Answer, in another place. absent: the Answer has no more of it.

A word that is not in our Dictionary comes back as unknown_word and spends no Guess. It may well be a real word that we lack.

The Answer comes with the board once the Game is over. To post a result, use the text in share, which gives nothing away. These Games are anonymous, so they add to no Streak and earn no Badge.`,
} as const;

/** The revisions that open with `initialize`, newest first. */
const HANDSHAKE_PROTOCOLS = [
  McpProtocol.v2025_11_25,
  McpProtocol.v2025_06_18,
  McpProtocol.v2025_03_26,
  McpProtocol.v2024_11_05,
] as const;

type HandshakeProtocol = (typeof HANDSHAKE_PROTOCOLS)[number];

/** As much of a JSON-RPC message as it takes to choose who answers it. */
const Message = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.optionalKey(Schema.Union([Schema.String, Schema.Finite])),
    method: Schema.String,
    params: Schema.optionalKey(
      Schema.Struct({
        protocolVersion: Schema.optionalKey(Schema.String),
        _meta: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
      }),
    ),
  }),
);

/**
 * The revision to answer in, or undefined for a message that Effect's own endpoint takes: one of
 * 2026-07-28, which says so in `_meta`, or one that names a revision nobody here speaks.
 */
const handshakeProtocol = (
  { method, params }: typeof Message.Type,
  // What the specification says to take when a client sends no header.
  header = "2025-03-26",
): HandshakeProtocol | undefined => {
  const { _meta: meta = {}, protocolVersion } = params ?? {};
  if ("io.modelcontextprotocol/protocolVersion" in meta) return undefined;
  const named = (version: string | undefined) =>
    HANDSHAKE_PROTOCOLS.find((it) => it.protocolVersion === version);
  return method === "initialize"
    ? (named(protocolVersion) ?? HANDSHAKE_PROTOCOLS[0])
    : named(header);
};

const HANDSHAKE_ID = "wordlex-handshake";

const Answer = Schema.fromJsonString(
  Schema.Struct({ id: Schema.optionalKey(Schema.Union([Schema.String, Schema.Finite])) }),
);

/**
 * Answers one message of a client that opens with `initialize`, as a whole session: a handshake of
 * our own, the message, and the end.
 *
 * Effect's HTTP endpoint would keep that client's session in memory, and its next request can reach
 * another instance of the function. The specification lets a server have no sessions, so this one
 * hands out no session id and needs nothing remembered (ADR 0033).
 */
const answerInOwnSession = Effect.fn("answerInOwnSession")(function* (
  text: string,
  message: typeof Message.Type,
  protocol: HandshakeProtocol,
) {
  const isOpen = yield* Deferred.make<void>();
  const answers: Array<string> = [];
  // One message per line, and a client may have spread its JSON over several.
  const line = `${text.replaceAll(/[\r\n]+/g, " ")}\n`;
  const opening = {
    jsonrpc: "2.0",
    id: HANDSHAKE_ID,
    method: "initialize",
    params: {
      protocolVersion: protocol.protocolVersion,
      capabilities: {},
      clientInfo: { name: "http", version: "1" },
    },
  };
  const opened = `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`;
  const stdin =
    message.method === "initialize"
      ? Stream.make(line)
      : Stream.concat(
          Stream.make(`${JSON.stringify(opening)}\n`),
          Stream.fromEffect(Effect.as(Deferred.await(isOpen), opened + line)),
        );

  yield* McpServer.runStdio({ ...SERVER, protocols: [protocol] }).pipe(
    Effect.provideService(
      Stdio.Stdio,
      Stdio.make({
        args: Effect.succeed([]),
        stdin: Stream.encodeText(stdin),
        stderr: () => Sink.drain,
        stdout: () =>
          Sink.forEach((chunk) => {
            const answer = typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk);
            const { id } = Schema.decodeSync(Answer)(answer);
            if (id === message.id) answers.push(answer);
            return Deferred.succeed(isOpen, undefined);
          }),
      }),
    ),
    // Effect would take the session for one of HTTP, and look for its id in the headers.
    Effect.updateContext((context: Context.Context<McpServer.McpServer>) =>
      Context.omit(HttpServerRequest.HttpServerRequest)(context),
    ),
  );
  const [answer] = answers;
  return answer === undefined
    ? yield* Effect.die("an MCP request ended without an answer")
    : HttpServerResponse.text(answer, { contentType: "application/json" });
});

/** Takes the messages that Effect's sessionless endpoint cannot, and leaves it the rest. */
const HandshakeClients = HttpRouter.middleware(
  Effect.map(
    McpServer.McpServer,
    (server) => (handler) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        // The endpoint refuses a web page of another site by its Origin, and all but JSON.
        const isOurs =
          request.method === "POST" &&
          request.headers["origin"] === undefined &&
          request.headers["content-type"]?.startsWith("application/json") === true;
        if (!isOurs) return yield* handler;

        const text = yield* Effect.orElseSucceed(request.text, () => "");
        const message = Option.getOrUndefined(Schema.decodeOption(Message)(text));
        const protocol =
          message && handshakeProtocol(message, request.headers["mcp-protocol-version"]);
        if (!message || !protocol) return yield* handler;
        // A notification wants no answer, and nothing here outlives a request for it to change.
        if (message.id === undefined) return HttpServerResponse.empty({ status: 202 });
        return yield* answerInOwnSession(text, message, protocol).pipe(
          Effect.provideService(McpServer.McpServer, server),
        );
      }).pipe(
        Effect.provideService(HttpServerRequest.MaxBodySize, ByteSize.kibibytes(64)),
        Effect.map(HttpServerResponse.setHeader("cache-control", "private, no-store")),
      ),
  ),
).layer;

/** `/mcp`: the same three tools for every client, whichever revision of MCP it speaks. */
export const McpLive = McpServer.layerHttpRequestScoped({
  ...SERVER,
  path: "/mcp",
  protocols: [McpProtocol.v2026_07_28],
  registrations: McpTools,
}).pipe(Layer.provide(HandshakeClients), Layer.provide(McpServer.McpServer.layer));
