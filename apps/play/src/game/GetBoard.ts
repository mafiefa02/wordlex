import { wordlexDay } from "@wordlex/domain/day";
import { Effect, Schema, SchemaTransformation, Struct } from "effect";
import { Query } from "effect/ui";
import { Board, Track } from "#api/Api";
import { ApiClient } from "#api/ApiClient";
import { Trouble, toTrouble } from "./Trouble.ts";

/**
 * A board as `BoardSnapshots` saves it: without its Answer, and refused once its WordleX Day is
 * over.
 *
 * The API sends the Answer the moment a Game ends, but a lost board keeps it from the Player until
 * rollover. Saved here, it would sit in plain sight for hours before that.
 */
const SavedBoard = Board.mapFields(Struct.omit(["answer"])).check(
  Schema.makeFilter(({ day }) => day === wordlexDay(), { expected: "a board of today" }),
);

const BoardWithSnapshot = SavedBoard.pipe(
  Schema.decodeTo(
    Schema.toType(Board),
    SchemaTransformation.transform({
      decode: (saved): Board => saved,
      encode: ({ answer: _answer, ...board }) => board,
    }),
  ),
);

/**
 * Today's board on one Track, and the only place in the browser that holds one.
 *
 * It is read again each time its Track opens, and at no other time (ADR 0031). A board that
 * arrived on its own could replace the Tiles while they turn.
 */
export class GetBoard extends Query.Service<GetBoard>()("play/GetBoard", {
  args: Track,
  success: BoardWithSnapshot,
  error: Trouble,
  staleTime: 0,
  refetchOnVisibility: false,
  refetchOnConnectivity: false,
  persist: true,
  // A server render carries no cookie, so it would answer for an anonymous Player with no Game.
  server: false,
}) {
  static readonly layer = this.toLayer(
    ApiClient.useSync(
      (api) => (params) =>
        api.daily.board({ params }).pipe(
          Effect.map(({ data }) => data.game),
          Effect.catch((error) => Effect.flatMap(toTrouble(error), Effect.fail)),
        ),
    ),
  );
}
