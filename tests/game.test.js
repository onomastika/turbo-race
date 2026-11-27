import test from 'node:test';
import assert from 'node:assert/strict';
import { PACKS, createRace, answerQuestion, availableActions, takeAction, shuffledQuestions } from '../game.js';

const fixedRandom = () => 0;
const startAnswer = (race, correct = true) => answerQuestion(race, correct ? race.questions[race.currentQuestion].correct : (race.questions[race.currentQuestion].correct + 1) % 4);

test('all built-in packs contain valid, playable questions', () => {
  for (const pack of Object.values(PACKS)) {
    assert.ok(pack.length >= 10);
    for (const question of pack) {
      assert.equal(question.answers.length, 4);
      assert.ok(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < question.answers.length);
      assert.ok(question.prompt.length > 0);
    }
  }
});

test('Flyers Grammar is an original fill-the-gap question pack', () => {
  assert.equal(PACKS.flyers.length, 20);
  for (const question of PACKS.flyers) {
    assert.match(question.prompt, /_____/);
    assert.equal(question.mode, 'fill-the-gap');
    assert.notEqual(question.answers[question.correct], undefined);
  }
});

test('race lengths produce enough alternating turns for both teams', () => {
  assert.equal(createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.animals, random: fixedRandom }).questions.length, 12);
  assert.equal(createRace({ names: ['One', 'Two'], length: 24, pack: PACKS.animals, random: fixedRandom }).questions.length, 24);
  for (const question of shuffledQuestions(PACKS.animals, 12, Math.random)) assert.ok(question.correct >= 0 && question.correct < question.answers.length);
});

test('correct and wrong answers grant energy but never move either car', () => {
  const race = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.animals, random: fixedRandom });
  const correct = startAnswer(race);
  assert.equal(correct.correct, true); assert.equal(correct.energyAward, 2); assert.equal(correct.energy, 2);
  assert.deepEqual(race.positions, [0, 0]);
  assert.equal(availableActions(race).find((action) => action.id === 'accelerate').affordable, true);
  const move = takeAction(race, 'accelerate');
  assert.equal(move.positions[0], 2); assert.equal(race.energy[0], 1); assert.equal(race.currentQuestion, 1);

  const wrong = startAnswer(race, false);
  assert.equal(wrong.correct, false); assert.equal(wrong.energyAward, 1); assert.equal(wrong.energy, 1);
  assert.ok(wrong.correctAnswer); assert.deepEqual(race.positions, [2, 0]);
});

test('a team streak grants bonus energy, capped at six', () => {
  const race = createRace({ names: ['One', 'Two'], length: 24, pack: PACKS.animals, random: fixedRandom });
  startAnswer(race); takeAction(race, 'accelerate');
  startAnswer(race); takeAction(race, 'accelerate');
  startAnswer(race); takeAction(race, 'accelerate');
  startAnswer(race); takeAction(race, 'accelerate');
  startAnswer(race); takeAction(race, 'accelerate');
  const third = startAnswer(race);
  assert.equal(third.streak, 3); assert.equal(third.energyAward, 3); assert.equal(race.energy[0], 4);
  const capped = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.animals, random: fixedRandom });
  capped.energy[0] = 5; capped.streaks[0] = 2;
  startAnswer(capped);
  assert.equal(capped.energy[0], 6);
});

test('nitro spends three energy for five spaces and Redline can win big or spin out', () => {
  const race = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.animals, random: fixedRandom });
  startAnswer(race); takeAction(race, 'accelerate');
  startAnswer(race); takeAction(race, 'accelerate');
  startAnswer(race); // Team One has enough banked energy for Nitro.
  assert.equal(availableActions(race).find((action) => action.id === 'nitro').affordable, true);
  assert.equal(takeAction(race, 'nitro').positions[0], 7);

  const jackpotRace = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.food, random: fixedRandom });
  jackpotRace.positions[0] = 4;
  startAnswer(jackpotRace); jackpotRace.energy[0] += 2;
  assert.equal(takeAction(jackpotRace, 'redline', () => 0.1).positions[0], 11);

  const spinoutRace = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.food, random: fixedRandom });
  spinoutRace.positions[0] = 4;
  startAnswer(spinoutRace); spinoutRace.energy[0] += 2;
  assert.equal(takeAction(spinoutRace, 'redline', () => 0.9).positions[0], 1);
});

test('a shield blocks an oil slick and is consumed', () => {
  const race = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.school, random: fixedRandom });
  startAnswer(race); takeAction(race, 'shield');
  assert.equal(race.shields[0], 1);
  startAnswer(race);
  const oil = takeAction(race, 'oil');
  assert.equal(oil.blocked, true); assert.equal(race.shields[0], 0); assert.equal(race.positions[0], 0);
});

test('oil slick moves the opponent back and the first car to the finish wins', () => {
  const race = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.school, random: fixedRandom });
  race.positions[0] = 5; race.positions[1] = 4;
  startAnswer(race); race.energy[0] += 2;
  assert.equal(takeAction(race, 'oil').positions[1], 2);

  const finish = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.school, random: fixedRandom });
  finish.positions[0] = 10; finish.energy[0] = 3;
  startAnswer(finish);
  const result = takeAction(finish, 'nitro');
  assert.equal(result.positions[0], 12); assert.equal(result.winner, 0);
  assert.throws(() => answerQuestion(finish, 0), /not ready/);
});

test('unaffordable actions and invalid setup are rejected', () => {
  const race = createRace({ names: ['One', 'Two'], length: 12, pack: PACKS.animals, random: fixedRandom });
  assert.throws(() => takeAction(race, 'accelerate'), /Answer a question/);
  startAnswer(race, false);
  assert.equal(availableActions(race).find((action) => action.id === 'nitro').affordable, false);
  assert.throws(() => takeAction(race, 'nitro'), /Not enough energy/);
  assert.throws(() => createRace({ names: ['One', ' '], length: 12, pack: PACKS.animals }), /names/);
  assert.throws(() => createRace({ names: ['One', 'Two'], length: 16, pack: PACKS.animals }), /length/);
});
