# Turbo Race

A tiny, free, browser-based English vocabulary game for the classroom. Split the class into two teams, choose a word pack, and get the cars moving with correct answers.

## Play

1. Choose **Animal friends**, **Yummy food**, **At school**, or **Colors & things**.
2. Set team names and a short (4), just right (6), or Grand Prix (8) race.
3. Read the question aloud, let the active team discuss, then tap an answer (or press **A–D**).
4. Correct answers advance the team by 100 metres. Every third correct answer in a row earns a 150 metre super boost.
5. The first team to the finish wins. A wrong answer shows the right word and passes the turn.

The game is a static site with no account, tracking, server, build step, or paid services. Original car illustrations are included as SVGs.

## Run locally

```sh
npm test
npm run serve
```

Open http://localhost:4173. GitHub Actions publishes the root of `main` to GitHub Pages after each push.
