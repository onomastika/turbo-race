# Turbo Race

A tiny, free, browser-based English vocabulary game for the classroom. Split the class into teams, choose a word pack, and send Pikachu, Charmander, Bulbasaur, and Squirtle racing with correct answers.

## Play

1. Choose **Flyers Grammar** to complete original questions with a missing word, or pick an existing vocabulary pack.
2. Choose two to four teams, set their names, and pick a short (4), just right (6), or Grand Prix (8) race.
3. Read the question aloud, let the active team discuss, then tap an answer (or press **A–D**).
4. Answers earn energy instead of moving a Pokémon: 2 for a correct answer, 1 for a wrong answer. Every third correct answer in a team's streak earns 1 bonus energy.
5. Choose what to do with your energy: accelerate, use nitro, set a shield, attack the other team with an oil slick, or risk a Redline gamble.
6. The first team to reach the finish wins. Redline can move you 7 spaces forward or send you 3 spaces back.
7. Use **Projector mode** during a class game for a full-screen, high-contrast, large-type layout.

Flyers Grammar is an original practice set built around the short question and answer skills of A2 Flyers Speaking Part 2. It is not copied from an official test.

The Pokémon racers bounce as the teams move and animate their boost, nitro, jackpot, and slip actions. The game respects reduced-motion preferences. Original Pokémon-style SVG illustrations are included with the static site.

The game is a static site with no account, tracking, server, build step, or paid services.

## Run locally

```sh
npm test
npm run serve
```

Open http://localhost:4173. GitHub Actions publishes the root of `main` to GitHub Pages after each push.
