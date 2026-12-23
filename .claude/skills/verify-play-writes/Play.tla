------------------------------- MODULE Play --------------------------------
(* Starting a Game and sending a Guess, on one Track for one WordleX Day.    *)
(*                                                                           *)
(* Each action is one SQL statement, or one commit, of these functions in    *)
(* apps/play/src/server:                                                     *)
(*   StartGame.ts    startOrResume, claimGame                                *)
(*   SubmitGuess.ts  spendGuess                                              *)
(*   Games.ts        transactAsPlayer, gameForRequest                        *)
(*   Players.ts      claimTodaysGames                                        *)
(* Transactions run at Postgres READ COMMITTED: a statement sees what was    *)
(* committed when it ran, and what its own transaction wrote. An insert that *)
(* collides with another transaction's uncommitted row waits for it.         *)
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS
  Requests,   \* 1..n. A request sends once. A retry is another request with the same key.
  Browsers,
  StartKeys,  \* Idempotency-Keys for POST /api/game
  GuessKeys,  \* Idempotency-Keys for POST /api/guess
  Budget,     \* guessBudget(length). The real one is 6 to 8.
  Kinds,      \* which of {"start", "guess"} are sent
  MaxSignIns,
  Opened,     \* the browsers that begin with the token of one Game that is already started
  Guards,     \* the protections that are switched on. The code has all of AllGuards.
  None        \* a value that equals nothing else

AllGuards == {
  "game_key_unique",       \* constraint game_daily_idempotency_key
  "game_player_unique",    \* constraint game_player_daily_key
  "row_lock",              \* spendGuess: select ... for update
  "key_check",             \* spendGuess: the key is looked up before anything is spent
  "word_check",            \* spendGuess: a key that comes back with another word is refused
  "status_check",          \* spendGuess: a Game that is over refuses a Guess
  "guess_position_unique", \* constraint guess_game_position_key
  "guess_key_unique"       \* constraint guess_game_idempotency_key
}
ASSUME Guards \subseteq AllGuards

Words == {"answer", "wrong"}

VARIABLES
  game,     \* Every Game row. Its id is the request that inserted it, or 0 for an opened one.
  guess,    \* Every committed Guess: [game, position, word, key]
  lock,     \* game id -> the request that holds its row lock, or None
  token,    \* browser -> the Game its cookie names, or None
  signedIn, \* browser -> whether it is signed in. Every browser signs in as the same Player.
  signIns,
  req,      \* request -> what was sent, with the cookies it was sent with
  pc,       \* request -> its next statement
  mem,      \* request -> what its transaction has read
  wrote,    \* request -> the Guess its transaction has inserted and not committed, or None
  answer    \* request -> what the server decided, or None

vars == <<game, guess, lock, token, signedIn, signIns, req, pc, mem, wrote, answer>>

Ids == Requests \cup {0}
NoGame == [state |-> "absent", player |-> FALSE, key |-> None, status |-> "playing"]
Row(player, key) == [state |-> "committed", player |-> player, key |-> key, status |-> "playing"]
NoMem == [game |-> None, status |-> None, count |-> 0]

Committed == {g \in Ids : game[g].state = "committed"}
Inserted == {g \in Ids : game[g].state = "inserted"}
GuessesOf(g) == {x \in guess : x.game = g}
Max(S) == CHOOSE m \in S : \A n \in S : n <= m

Init ==
  /\ game = [g \in Ids |-> IF Opened /= {} /\ g = 0 THEN Row(FALSE, "opened") ELSE NoGame]
  /\ guess = {}
  /\ lock = [g \in Ids |-> None]
  /\ token = [b \in Browsers |-> IF b \in Opened THEN 0 ELSE None]
  /\ signedIn = [b \in Browsers |-> FALSE]
  /\ signIns = 0
  /\ req = [r \in Requests |-> None]
  /\ pc = [r \in Requests |-> "unsent"]
  /\ mem = [r \in Requests |-> NoMem]
  /\ wrote = [r \in Requests |-> None]
  /\ answer = [r \in Requests |-> None]

Goto(r, step) == pc' = [pc EXCEPT ![r] = step]
Remember(r, m) == mem' = [mem EXCEPT ![r] = m]
\* The transaction ends without writing, and the answer goes out.
Decide(r, what) ==
  /\ answer' = [answer EXCEPT ![r] = what]
  /\ Goto(r, "answering")
  /\ lock' = [g \in Ids |-> IF lock[g] = r THEN None ELSE lock[g]]

---------------------------------------------------------------------------
(* The browser *)

\* Requests are numbered in the order they are sent, which loses nothing.
Send(r) ==
  /\ pc[r] = "unsent"
  /\ \A earlier \in Requests : earlier < r => pc[earlier] /= "unsent"
  /\ \E b \in Browsers, kind \in Kinds :
       \E key \in (IF kind = "start" THEN StartKeys ELSE GuessKeys),
          word \in (IF kind = "start" THEN {None} ELSE Words) :
         req' = [req EXCEPT ![r] =
           [kind |-> kind, from |-> b, key |-> key, word |-> word,
            token |-> token[b], signedIn |-> signedIn[b]]]
  /\ Goto(r, "find")
  /\ UNCHANGED <<game, guess, lock, token, signedIn, signIns, mem, wrote, answer>>

\* A request that is over is forgotten, so that TLC does not tell its histories apart.
Forget(r) ==
  /\ Goto(r, "done")
  /\ req' = [req EXCEPT ![r] = None]
  /\ mem' = [mem EXCEPT ![r] = NoMem]
  /\ answer' = [answer EXCEPT ![r] = None]

\* The answer arrives, and a start sets the cookie.
Receive(r) ==
  /\ pc[r] = "answering"
  /\ Forget(r)
  /\ token' = IF answer[r] = "started"
              THEN [token EXCEPT ![req[r].from] = mem[r].game] ELSE token
  /\ UNCHANGED <<game, guess, lock, signedIn, signIns, wrote>>

\* The answer is lost on the way. What was committed stays committed.
LoseAnswer(r) ==
  /\ pc[r] = "answering"
  /\ Forget(r)
  /\ UNCHANGED <<game, guess, lock, token, signedIn, signIns, wrote>>

\* The connection drops or the server stops before the commit. Postgres rolls back.
Abort(r) ==
  /\ pc[r] \notin {"unsent", "answering", "done"}
  /\ Forget(r)
  /\ game' = IF game[r].state = "inserted" THEN [game EXCEPT ![r] = NoGame] ELSE game
  /\ wrote' = [wrote EXCEPT ![r] = None]
  /\ lock' = [g \in Ids |-> IF lock[g] = r THEN None ELSE lock[g]]
  /\ UNCHANGED <<guess, token, signedIn, signIns>>

\* claimTodaysGames. One statement that commits on its own. It waits for the row lock, and for an
\* uncommitted Game of the same Player.
SignIn(b) ==
  /\ signIns < MaxSignIns
  /\ ~signedIn[b]
  /\ \A g \in Inserted : ~game[g].player
  /\ token[b] /= None => lock[token[b]] = None
  /\ signIns' = signIns + 1
  /\ signedIn' = [signedIn EXCEPT ![b] = TRUE]
  /\ LET g == token[b] IN
     game' = IF /\ g /= None
                /\ g \in Committed
                /\ ~game[g].player
                /\ \A other \in Committed : ~game[other].player
             THEN [game EXCEPT ![g].player = TRUE] ELSE game
  /\ UNCHANGED <<guess, lock, token, req, pc, mem, wrote, answer>>

\* The Game tokens stay in the browser (ADR 0022).
SignOut(b) ==
  /\ signedIn[b]
  /\ signedIn' = [signedIn EXCEPT ![b] = FALSE]
  /\ UNCHANGED <<game, guess, lock, token, signIns, req, pc, mem, wrote, answer>>

---------------------------------------------------------------------------
(* gameForRequest *)

Mine(r) ==
  IF req[r].signedIn
  THEN {g \in Committed : game[g].player}
  ELSE {g \in Committed : g = req[r].token /\ ~game[g].player}

Find(r) ==
  /\ pc[r] = "find"
  /\ UNCHANGED <<game, guess, token, signedIn, signIns, req, wrote>>
  /\ IF Mine(r) /= {}
     THEN \E g \in Mine(r) :
            /\ Remember(r, [NoMem EXCEPT !.game = g])
            /\ IF req[r].kind = "start" THEN Decide(r, "started")
               ELSE Goto(r, "lock") /\ UNCHANGED <<lock, answer>>
     ELSE /\ UNCHANGED mem
          /\ IF req[r].kind = "guess" THEN Decide(r, "no_game_token")
             ELSE /\ Goto(r, "insert")
                  /\ UNCHANGED <<lock, answer>>

---------------------------------------------------------------------------
(* claimGame *)

\* Two Games that a unique constraint will not let exist together.
Collide(g, r) ==
  \/ "game_key_unique" \in Guards /\ game[g].key = req[r].key
  \/ "game_player_unique" \in Guards /\ game[g].player /\ req[r].signedIn

InsertGame(r) ==
  /\ pc[r] = "insert"
  /\ \A g \in Inserted : ~Collide(g, r)
  /\ UNCHANGED <<guess, lock, token, signedIn, signIns, req, wrote, answer>>
  /\ IF \E g \in Committed : Collide(g, r)
     THEN Goto(r, "lookup") /\ UNCHANGED <<game, mem>>
     ELSE /\ game' = [game EXCEPT ![r] =
               [Row(req[r].signedIn, req[r].key) EXCEPT !.state = "inserted"]]
          /\ Remember(r, [NoMem EXCEPT !.game = r])
          /\ Goto(r, "commit")

Named(r) ==
  IF req[r].signedIn THEN {g \in Committed : game[g].player}
  ELSE {g \in Committed : game[g].key = req[r].key}

LookUpGame(r) ==
  /\ pc[r] = "lookup"
  /\ UNCHANGED <<game, guess, token, signedIn, signIns, req, wrote>>
  /\ IF Named(r) = {}
     THEN /\ Decide(r, IF req[r].signedIn THEN "key_reused" ELSE "defect")
          /\ UNCHANGED mem
     ELSE \E g \in Named(r) :
            /\ Remember(r, [NoMem EXCEPT !.game = g])
            /\ Decide(r, IF ~req[r].signedIn /\ GuessesOf(g) /= {}
                         THEN "key_reused" ELSE "started")

CommitGame(r) ==
  /\ pc[r] = "commit"
  /\ req[r].kind = "start"
  /\ game' = [game EXCEPT ![r].state = "committed"]
  /\ Decide(r, "started")
  /\ UNCHANGED <<guess, token, signedIn, signIns, req, mem, wrote>>

---------------------------------------------------------------------------
(* spendGuess *)

LockGame(r) ==
  /\ pc[r] = "lock"
  /\ LET g == mem[r].game IN
     /\ "row_lock" \in Guards => lock[g] = None
     /\ lock' = IF "row_lock" \in Guards THEN [lock EXCEPT ![g] = r] ELSE lock
     /\ Remember(r, [mem[r] EXCEPT !.status = game[g].status])
  /\ Goto(r, "read")
  /\ UNCHANGED <<game, guess, token, signedIn, signIns, req, wrote, answer>>

ReadBoard(r) ==
  /\ pc[r] = "read"
  /\ Remember(r, [mem[r] EXCEPT !.count = Cardinality(GuessesOf(mem[r].game))])
  /\ Goto(r, "check")
  /\ UNCHANGED <<game, guess, lock, token, signedIn, signIns, req, wrote, answer>>

CheckKey(r) ==
  /\ pc[r] = "check"
  /\ LET already == {x \in GuessesOf(mem[r].game) : x.key = req[r].key} IN
     IF "key_check" \in Guards /\ already /= {}
     THEN Decide(r, IF /\ "word_check" \in Guards
                        /\ \A x \in already : x.word /= req[r].word
                     THEN "key_reused" ELSE "scored")
     ELSE IF "status_check" \in Guards /\ mem[r].status /= "playing"
     THEN Decide(r, "game_over")
     ELSE Goto(r, "spend") /\ UNCHANGED <<lock, answer>>
  /\ UNCHANGED <<game, guess, token, signedIn, signIns, req, mem, wrote>>

SameRow(x, y) ==
  /\ x.game = y.game
  /\ \/ "guess_position_unique" \in Guards /\ x.position = y.position
     \/ "guess_key_unique" \in Guards /\ x.key = y.key

\* The insert, and the update of the Game's status that follows it. Nobody can see either one
\* before the commit.
InsertGuess(r) ==
  /\ pc[r] = "spend"
  /\ LET row == [game |-> mem[r].game, position |-> mem[r].count + 1,
                 word |-> req[r].word, key |-> req[r].key] IN
     /\ \A other \in Requests \ {r} : wrote[other] /= None => ~SameRow(wrote[other], row)
     /\ IF \E x \in guess : SameRow(x, row)
        THEN Decide(r, "server_error") /\ UNCHANGED wrote
        ELSE /\ wrote' = [wrote EXCEPT ![r] = row]
             /\ Goto(r, "commit")
             /\ UNCHANGED <<lock, answer>>
  /\ UNCHANGED <<game, guess, token, signedIn, signIns, req, mem>>

CommitGuess(r) ==
  /\ pc[r] = "commit"
  /\ req[r].kind = "guess"
  /\ guess' = guess \cup {wrote[r]}
  /\ wrote' = [wrote EXCEPT ![r] = None]
  /\ game' = [game EXCEPT ![mem[r].game].status =
       IF wrote[r].word = "answer" THEN "won"
       ELSE IF wrote[r].position = Budget THEN "lost" ELSE @]
  /\ Decide(r, "scored")
  /\ UNCHANGED <<token, signedIn, signIns, req, mem>>

---------------------------------------------------------------------------

Next ==
  \/ \E r \in Requests :
       \/ Send(r) \/ Receive(r) \/ LoseAnswer(r) \/ Abort(r)
       \/ Find(r) \/ InsertGame(r) \/ LookUpGame(r) \/ CommitGame(r)
       \/ LockGame(r) \/ ReadBoard(r) \/ CheckKey(r) \/ InsertGuess(r) \/ CommitGuess(r)
  \/ \E b \in Browsers : SignIn(b) \/ SignOut(b)

\* Keys and browsers are interchangeable, so TLC checks one of each arrangement.
Interchangeable ==
  Permutations(StartKeys) \cup Permutations(GuessKeys) \cup Permutations(Browsers)

Spec == Init /\ [][Next]_vars

---------------------------------------------------------------------------
(* The rule, in parts *)

OneGamePerKey ==
  \A g, h \in Committed : g /= h => game[g].key /= game[h].key

OneGamePerPlayer ==
  \A g, h \in Committed : g /= h => ~(game[g].player /\ game[h].player)

OneGuessPerKey ==
  \A x, y \in guess : x /= y => ~(x.game = y.game /\ x.key = y.key)

WithinBudget ==
  \A g \in Ids : Cardinality(GuessesOf(g)) <= Budget

\* No Guess lands after the one that ended the Game.
NothingAfterTheEnd ==
  \A x \in guess : x.word = "answer" => x.position = Max({y.position : y \in GuessesOf(x.game)})

\* A Player who is told that a Guess was scored has that Guess on the board, with that word.
ScoredIsTrue ==
  \A r \in Requests : answer[r] = "scored" =>
    \E x \in guess : x.game = mem[r].game /\ x.key = req[r].key /\ x.word = req[r].word

\* The code never reaches the branch it calls impossible, and no constraint has to save it.
NoCrash ==
  \A r \in Requests : answer[r] \notin {"defect", "server_error"}

\* Not promised, and not true. SKILL.md tells the story of it.
OneGuessPerKeyInAnyGame ==
  \A x, y \in guess : x /= y => x.key /= y.key
=============================================================================
