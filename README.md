# Poker Trainer

Practice Texas Hold'em: five quick drills, a six-player table against bots with a coach,
a "my leaks" scoreboard, a cheat sheet,
a hand-rankings side panel and a guide to table seats.
Drills walk you through the questions to ask before acting, in plain words. Play chips only.

The coach uses starting-hand charts, win-chance simulation and rules of thumb. It is not a solver.

## Run

    npm start        # http://localhost:8660, also prints the home Wi-Fi address
    npm test

When served this way, every hand is saved to `logs/hands.jsonl` (`node show.mjs flagged` to read).
The published web version keeps hands in your browser; use **Copy for Claude** or **Export log**.
