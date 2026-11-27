import { PACKS, createRace, answerQuestion, advanceQuestion } from './game.js';

const $ = (selector) => document.querySelector(selector);
const screens = { setup: $('#setup-screen'), race: $('#race-screen'), result: $('#result-screen') };
const topicSelect = $('#topic-select');
const teamInputs = [$('#team-one'), $('#team-two')];
const laneNames = [$('#lane-name-one'), $('#lane-name-two')];
const scores = [$('#distance-one'), $('#distance-two')];
const progress = [$('#progress-one'), $('#progress-two')];
const cars = [$('#car-one'), $('#car-two')];
let selectedLength = 6;
let race = null;
let soundEnabled = true;
let audioContext;

function showScreen(name) {
  Object.entries(screens).forEach(([key, screen]) => screen.classList.toggle('hidden', key !== name));
  if (name === 'race') $('#question-prompt').focus?.({ preventScroll: true });
}

function playTone(type) {
  if (!soundEnabled) return;
  try {
    audioContext ??= new AudioContext();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    const now = audioContext.currentTime;
    oscillator.frequency.setValueAtTime(type === 'correct' ? 660 : type === 'wrong' ? 190 : 440, now);
    if (type === 'correct') oscillator.frequency.exponentialRampToValueAtTime(990, now + 0.14);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    oscillator.connect(gain); gain.connect(audioContext.destination);
    oscillator.start(now); oscillator.stop(now + 0.2);
  } catch { /* Sound is optional. */ }
}

function updateTrack() {
  race.names.forEach((name, team) => {
    laneNames[team].textContent = name;
    scores[team].textContent = race.scores[team];
    progress[team].style.width = `${Math.min(100, race.scores[team] / (race.length * 100) * 100)}%`;
    cars[team].style.left = `min(calc(${Math.min(100, race.scores[team] / (race.length * 100) * 100)}% - 1px), calc(100% - 54px))`;
    cars[team].classList.remove('boost');
    void cars[team].offsetWidth;
    if (race.scores[team] > 0) cars[team].classList.add('boost');
  });
  const round = Math.floor(race.currentQuestion / 2) + 1;
  $('#round-label').textContent = `ROUND ${Math.min(round, race.length)} OF ${race.length}`;
  $('#streak-value').textContent = race.streaks[race.currentQuestion % 2];
}

function renderQuestion() {
  if (race.winner !== null || race.currentQuestion >= race.questions.length) return finishRace();
  const question = race.questions[race.currentQuestion];
  const team = race.currentQuestion % 2;
  $('#turn-name').textContent = `${race.names[team].toLocaleUpperCase()}' TURN`;
  $('.turn-dot').style.background = team === 0 ? 'var(--blue)' : 'var(--coral)';
  $('#question-count').textContent = `QUESTION ${race.currentQuestion + 1}`;
  $('#question-prompt').textContent = question.prompt;
  $('#answer-feedback').textContent = '';
  $('#answer-feedback').className = 'answer-feedback';
  const grid = $('#answer-grid');
  grid.replaceChildren();
  question.answers.forEach((answer, index) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'answer-button';
    button.innerHTML = `<span class="answer-letter">${String.fromCharCode(65 + index)}</span><span></span>`;
    button.lastElementChild.textContent = answer;
    button.addEventListener('click', () => chooseAnswer(index, button), { once: true });
    grid.append(button);
  });
  updateTrack();
}

function chooseAnswer(index, selectedButton) {
  const result = answerQuestion(race, index);
  [...$('#answer-grid').children].forEach((button, i) => {
    button.disabled = true;
    if (i === race.questions[race.currentQuestion].correct) button.classList.add('correct');
    else if (button === selectedButton) button.classList.add('incorrect');
  });
  const feedback = $('#answer-feedback');
  feedback.classList.toggle('wrong', !result.correct);
  if (result.correct) {
    feedback.textContent = result.streak % 3 === 0 ? `SUPER BOOST! +${result.points} metres! Three in a row!` : `TURBO BOOST! +${result.points} metres! Great answer!`;
    playTone('correct');
  } else {
    feedback.textContent = `Not quite! The answer is “${result.correctAnswer}”. Next team, get ready!`;
    $('.question-card').classList.remove('shake'); void $('.question-card').offsetWidth; $('.question-card').classList.add('shake');
    playTone('wrong');
  }
  updateTrack();
  if (race.winner !== null) {
    window.setTimeout(finishRace, 1100);
  } else {
    window.setTimeout(() => { advanceQuestion(race); renderQuestion(); }, 1700);
  }
}

function finishRace() {
  const winner = race.winner;
  const ranked = race.names.map((name, index) => ({ name, score: race.scores[index], index })).sort((a, b) => b.score - a.score);
  $('#result-title').textContent = winner === null ? 'Fantastic finish!' : 'What a race!';
  $('#result-subtitle').textContent = winner === null ? `It's a tie! Both teams raced all the way.` : `${race.names[winner]} take the trophy!`;
  $('#podium').replaceChildren(...ranked.map((team, rank) => {
    const article = document.createElement('div'); article.className = 'podium-card';
    const car = document.createElement('img'); car.className = 'podium-car'; car.src = team.index === 0 ? 'assets/car-blue.svg' : 'assets/car-coral.svg'; car.alt = '';
    const info = document.createElement('div'); info.className = 'podium-info';
    const title = document.createElement('strong'); title.textContent = team.name;
    const distance = document.createElement('small'); distance.textContent = `${team.score} metres`;
    info.append(title, distance);
    const medal = document.createElement('span'); medal.className = 'podium-medal'; medal.textContent = rank === 0 && winner !== null ? '🥇' : rank === 0 ? '🏁' : '🥈';
    article.append(car, info, medal); return article;
  }));
  showScreen('result');
  if (winner !== null) playTone('finish');
}

function startRace() {
  const names = teamInputs.map((input, index) => input.value.trim() || `Team ${index + 1}`);
  try { race = createRace({ names, length: selectedLength, pack: PACKS[topicSelect.value] }); }
  catch (error) { $('#hero-title').setAttribute('aria-label', error.message); return; }
  showScreen('race'); renderQuestion(); playTone('start');
}

$('.length-buttons').addEventListener('click', (event) => {
  const button = event.target.closest('[data-length]');
  if (!button) return;
  selectedLength = Number(button.dataset.length);
  $('.length-button.selected')?.classList.remove('selected');
  button.classList.add('selected');
});
$('#start-button').addEventListener('click', startRace);
$('#quit-button').addEventListener('click', () => showScreen('setup'));
$('#play-again-button').addEventListener('click', startRace);
$('#new-teams-button').addEventListener('click', () => showScreen('setup'));
$('#sound-toggle').addEventListener('click', (event) => {
  soundEnabled = event.currentTarget.getAttribute('aria-pressed') !== 'true';
  event.currentTarget.setAttribute('aria-pressed', String(soundEnabled));
  event.currentTarget.setAttribute('aria-label', soundEnabled ? 'Mute sound' : 'Turn sound on');
  if (soundEnabled) playTone('start');
});

document.addEventListener('keydown', (event) => {
  if (screens.race.classList.contains('hidden') || event.altKey || event.ctrlKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  const index = ['a', 'b', 'c', 'd'].indexOf(key);
  if (index >= 0) $('#answer-grid').children[index]?.click();
});
