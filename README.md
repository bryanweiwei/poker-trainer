# Poker Trainer

Practice Texas Hold'em: five quick drills, a six-player table against bots with a coach,
a "my leaks" scoreboard and a cheat sheet. Play chips only.

The coach uses starting-hand charts, win-chance simulation and rules of thumb. It is not a solver.

## Run

    npm start        # http://localhost:8660, also prints the home Wi-Fi address
    npm test

When served this way, every hand is saved to `logs/hands.jsonl` (`node show.mjs flagged` to read).
The published web version keeps hands in your browser; use **Copy for Claude** or **Export log**.
