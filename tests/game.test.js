import test from 'node:test';
import assert from 'node:assert/strict';
import { PACKS, createRace, answerQuestion, advanceQuestion, shuffledQuestions } from '../game.js';

const fixedRandom = () => 0;

test('all built-in packs contain valid, playable questions', () => {
  for (const pack of Object.values(PACKS)) {
    assert.equal(pack.length, 10);
    for (const question of pack) {
      assert.equal(question.answers.length, 4);
      assert.ok(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < question.answers.length);
      assert.ok(question.prompt.length > 0);
    }
  }
});

test('question deck has exactly two questions per round and wraps when needed', () => {
  assert.equal(shuffledQuestions(PACKS.animals, 8, fixedRandom).length, 8);
  assert.equal(createRace({ names: ['One', 'Two'], length: 8, pack: PACKS.animals, random: fixedRandom }).questions.length, 16);
  for (const question of shuffledQuestions(PACKS.animals, 12, Math.random)) assert.ok(question.correct >= 0 && question.correct < question.answers.length);
});

test('correct answers reward each active team, and their third consecutive correct answer adds a super boost', () => {
  const race = createRace({ names: ['One', 'Two'], length: 4, pack: PACKS.animals, random: fixedRandom });
  const first = answerQuestion(race, race.questions[0].correct);
  assert.equal(first.correct, true); assert.equal(first.team, 0); assert.equal(first.points, 100); assert.equal(race.scores[0], 100);
  assert.equal(advanceQuestion(race), true);
  const teamTwo = answerQuestion(race, race.questions[1].correct);
  assert.equal(teamTwo.team, 1); assert.equal(teamTwo.points, 100); advanceQuestion(race);
  const second = answerQuestion(race, race.questions[2].correct);
  assert.equal(second.points, 100); advanceQuestion(race);
  answerQuestion(race, race.questions[3].correct); advanceQuestion(race);
  const third = answerQuestion(race, race.questions[4].correct);
  assert.equal(third.points, 150); assert.equal(third.streak, 3); assert.equal(race.scores[0], 350);
});

test('wrong answer breaks the streak, grants no distance, and switches teams', () => {
  const race = createRace({ names: ['One', 'Two'], length: 3, pack: PACKS.food, random: fixedRandom });
  const wrongIndex = (race.questions[0].correct + 1) % 4;
  const result = answerQuestion(race, wrongIndex);
  assert.equal(result.correct, false); assert.equal(race.scores[0], 0); assert.equal(race.streaks[0], 0);
  assert.equal(advanceQuestion(race), true); assert.equal(race.currentQuestion % 2, 1);
});

test('the first team to reach the finish wins and cannot answer again', () => {
  const race = createRace({ names: ['One', 'Two'], length: 2, pack: PACKS.school, random: fixedRandom });
  for (let i = 0; i < 4; i += 1) {
    answerQuestion(race, race.questions[i].correct);
    if (race.winner !== null) break;
    advanceQuestion(race);
  }
  assert.equal(race.winner, 0);
  assert.throws(() => answerQuestion(race, 0), /already been answered/);
});

test('invalid team names and lengths are rejected', () => {
  assert.throws(() => createRace({ names: ['One', ' '], length: 3, pack: PACKS.animals }), /names/);
  assert.throws(() => createRace({ names: ['One', 'Two'], length: 9, pack: PACKS.animals }), /length/);
});
