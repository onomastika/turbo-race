import { PACKS, createRace, answerQuestion, availableActions, takeAction } from './game.js';

const $ = (selector) => document.querySelector(selector);
const screens = { setup: $('#setup-screen'), race: $('#race-screen'), result: $('#result-screen') };
const topicSelect = $('#topic-select');
const teamInputs = [$('#team-one'), $('#team-two')];
const laneNames = [$('#lane-name-one'), $('#lane-name-two')];
const positions = [$('#distance-one'), $('#distance-two')];
const goals = [$('#goal-one'), $('#goal-two')];
const energies = [$('#energy-one'), $('#energy-two')];
const shields = [$('#shield-one'), $('#shield-two')];
const progress = [$('#progress-one'), $('#progress-two')];
const cars = [$('#car-one'), $('#car-two')];
let selectedLength = 18;
let race = null;
let soundEnabled = true;
let audioContext;
const laneRoads = [$('.lane-one .lane-road'), $('.lane-two .lane-road')];

function showScreen(name) {
  Object.entries(screens).forEach(([key, screen]) => screen.classList.toggle('hidden', key !== name));
  if (name !== 'race') {
    document.body.classList.remove('projector-mode');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }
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
    oscillator.frequency.setValueAtTime(type === 'correct' ? 660 : type === 'wrong' ? 190 : type === 'win' ? 880 : 440, now);
    if (type === 'correct' || type === 'win') oscillator.frequency.exponentialRampToValueAtTime(type === 'win' ? 1320 : 990, now + 0.14);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    oscillator.connect(gain); gain.connect(audioContext.destination);
    oscillator.start(now); oscillator.stop(now + 0.2);
  } catch { /* Sound is optional. */ }
}

function updateTrack() {
  race.names.forEach((name, team) => {
    laneNames[team].textContent = name;
    positions[team].textContent = race.positions[team];
    goals[team].textContent = race.length;
    energies[team].textContent = race.energy[team];
    shields[team].classList.toggle('hidden', race.shields[team] === 0);
    const percent = Math.min(100, race.positions[team] / race.length * 100);
    progress[team].style.width = `${percent}%`;
    cars[team].style.left = `min(calc(${percent}% - 1px), calc(100% - var(--car-width)))`;
  });
  const round = Math.floor(race.currentQuestion / 2) + 1;
  $('#round-label').textContent = `ROUND ${Math.min(round, race.rounds)} OF ${race.rounds}`;
  const actionTurnFinished = $('#race-board').classList.contains('mode-actions') && !race.pendingAnswer;
  const activeTeam = actionTurnFinished ? (race.currentQuestion + 1) % 2 : race.currentQuestion % 2;
  $('#streak-value').textContent = race.streaks[activeTeam];
  $('#active-energy').textContent = race.energy[activeTeam];
  $('#race-stage-turn-name').textContent = `${race.names[activeTeam].toLocaleUpperCase()} · CHOOSE A MOVE`;
  $('.race-stage-turn .turn-dot').style.background = activeTeam === 0 ? 'var(--blue)' : 'var(--coral)';
}

function renderQuestion() {
  if (race.winner !== null || race.currentQuestion >= race.questions.length) return finishRace();
  const question = race.questions[race.currentQuestion];
  $('#race-board').classList.add('mode-question');
  $('#race-board').classList.remove('mode-actions');
  $('#race-stage-turn').classList.add('hidden');
  const team = race.currentQuestion % 2;
  $('#turn-name').textContent = `${race.names[team].toLocaleUpperCase()}' TURN`;
  $('.turn-dot').style.background = team === 0 ? 'var(--blue)' : 'var(--coral)';
  $('#question-count').textContent = `QUESTION ${race.currentQuestion + 1}`;
  $('#question-prompt').textContent = question.prompt;
  $('#question-instruction').textContent = question.mode === 'fill-the-gap' ? 'Choose the missing word to complete the question' : 'Choose the correct answer';
  $('#answer-feedback').textContent = '';
  $('#answer-feedback').className = 'answer-feedback';
  $('#answer-grid').classList.remove('hidden');
  $('#action-panel').classList.add('hidden');
  $('#action-feedback').textContent = '';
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
    const streakBonus = result.energyAward === 3 ? ' +1 streak energy!' : '';
    feedback.textContent = `Correct! +${result.energyAward} energy.${streakBonus} Choose your move.`;
    playTone('correct');
  } else {
    feedback.textContent = `The answer is “${result.correctAnswer}”. +1 energy anyway—choose a move.`;
    $('.question-card').classList.remove('shake'); void $('.question-card').offsetWidth; $('.question-card').classList.add('shake');
    playTone('wrong');
  }
  updateTrack();
  window.setTimeout(renderActions, 500);
}

function renderActions() {
  $('#race-board').classList.remove('mode-question');
  $('#race-board').classList.add('mode-actions');
  $('#race-stage-turn').classList.remove('hidden');
  const actionPanel = $('#action-panel');
  actionPanel.classList.remove('hidden');
  $('#answer-grid').classList.add('hidden');
  const grid = $('#action-grid');
  grid.replaceChildren();
  availableActions(race).forEach((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `action-button${action.affordable ? '' : ' action-unavailable'}${action.risky ? ' action-risky' : ''}`;
    button.disabled = !action.affordable;
    button.setAttribute('aria-label', `${action.name}, costs ${action.cost} energy. ${action.detail}${action.risky ? ' Risky action.' : ''}`);
    const heading = document.createElement('span'); heading.className = 'action-heading';
    const icon = document.createElement('span'); icon.className = 'action-icon'; icon.textContent = action.icon;
    const name = document.createElement('strong'); name.textContent = action.name;
    const cost = document.createElement('span'); cost.className = 'action-cost'; cost.textContent = `⚡ ${action.cost}`;
    heading.append(icon, name, cost);
    const detail = document.createElement('span'); detail.className = 'action-detail'; detail.textContent = action.detail;
    button.append(heading, detail);
    if (action.risky) {
      const risky = document.createElement('span'); risky.className = 'risk-label'; risky.textContent = 'HIGH RISK';
      button.append(risky);
    }
    if (action.id === 'oil') {
      const target = document.createElement('span'); target.className = 'action-target'; target.textContent = `Target: ${race.names[1 - (race.currentQuestion % 2)]}`;
      button.append(target);
    }
    if (action.id === 'shield' && race.shields[race.currentQuestion % 2] > 0) {
      const ready = document.createElement('span'); ready.className = 'action-target'; ready.textContent = 'Already protected';
      button.append(ready);
    }
    button.addEventListener('click', () => chooseAction(action.id));
    grid.append(button);
  });
}

function actionMessage(result) {
  const team = race.names[result.team];
  if (result.action === 'accelerate') return `${team} accelerate: +2 spaces.`;
  if (result.action === 'nitro') return `${team} hit the nitro: +5 spaces!`;
  if (result.action === 'redline') return result.roll === 'jackpot' ? `${team} beat the odds: +7 spaces!` : `${team} spin out: −3 spaces.`;
  if (result.action === 'shield') return `${team} are shielded from the next oil slick.`;
  if (result.blocked) return `The shield blocks ${team}'s oil slick. No damage!`;
  return `${team} sent an oil slick. ${race.names[result.opponent]} slide back 2 spaces.`;
}

function animateAction(result) {
  const runner = (team, className) => {
    const car = cars[team];
    const road = laneRoads[team];
    car.classList.remove(className);
    road.classList.remove('race-running');
    void car.offsetWidth;
    car.classList.add(className);
    road.classList.add('race-running');
    window.setTimeout(() => {
      car.classList.remove(className);
      road.classList.remove('race-running');
    }, 1500);
  };
  if (['accelerate', 'nitro', 'redline'].includes(result.action)) {
    runner(result.team, `action-${result.action}${result.roll ? `-${result.roll}` : ''}`);
  }
  if (result.action === 'oil' && !result.blocked) runner(result.opponent, 'action-slip');
  if (result.action === 'oil' && result.blocked) shields[result.opponent].classList.add('shield-flash');
  if (result.action === 'shield') shields[result.team].classList.add('shield-flash');
  window.setTimeout(() => shields.forEach((badge) => badge.classList.remove('shield-flash')), 900);
}

function chooseAction(actionId) {
  const result = takeAction(race, actionId);
  animateAction(result);
  $('#action-feedback').textContent = actionMessage(result);
  $('#action-feedback').className = `action-feedback${actionId === 'redline' ? ' action-feedback-risk' : ''}`;
  [...$('#action-grid').children].forEach((button) => { button.disabled = true; });
  if (result.action === 'redline') playTone(result.roll === 'jackpot' ? 'win' : 'wrong');
  else playTone('action');
  updateTrack();
  $('#active-energy').textContent = race.energy[result.team];
  if (race.winner !== null || race.currentQuestion >= race.questions.length) {
    window.setTimeout(finishRace, 900);
  } else {
    window.setTimeout(renderQuestion, 1400);
  }
}

function finishRace() {
  const winner = race.winner;
  const ranked = race.names.map((name, index) => ({ name, position: race.positions[index], energy: race.energy[index], index })).sort((a, b) => b.position - a.position);
  const tied = winner === -1 || winner === null;
  $('#result-title').textContent = tied ? 'Photo finish!' : 'What a race!';
  $('#result-subtitle').textContent = tied ? `It's a tie at ${ranked[0].position} spaces!` : `${race.names[winner]} take the trophy!`;
  $('#podium').replaceChildren(...ranked.map((team, rank) => {
    const article = document.createElement('div'); article.className = 'podium-card';
    const car = document.createElement('img'); car.className = 'podium-car'; car.src = team.index === 0 ? 'assets/car-blue.svg' : 'assets/car-coral.svg'; car.alt = '';
    const info = document.createElement('div'); info.className = 'podium-info';
    const title = document.createElement('strong'); title.textContent = team.name;
    const distance = document.createElement('small'); distance.textContent = `${team.position} spaces · ${team.energy} energy left`;
    info.append(title, distance);
    const medal = document.createElement('span'); medal.className = 'podium-medal'; medal.textContent = rank === 0 && !tied ? '🥇' : rank === 0 ? '🏁' : '🥈';
    article.append(car, info, medal); return article;
  }));
  showScreen('result');
  if (!tied) playTone('win');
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
$('#projector-button').addEventListener('click', async () => {
  if (document.body.classList.contains('projector-mode')) {
    document.body.classList.remove('projector-mode');
    if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen().catch(() => {});
    $('#projector-button').textContent = '⛶ Projector mode';
    return;
  }
  document.body.classList.add('projector-mode');
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); }
  catch { /* Larger, high-contrast layout still works if fullscreen is unavailable. */ }
  $('#projector-button').textContent = '⛶ Projector mode on';
});
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) {
    document.body.classList.remove('projector-mode');
    $('#projector-button').textContent = '⛶ Projector mode';
  }
});
$('#play-again-button').addEventListener('click', startRace);
$('#new-teams-button').addEventListener('click', () => showScreen('setup'));
$('#sound-toggle').addEventListener('click', (event) => {
  soundEnabled = event.currentTarget.getAttribute('aria-pressed') !== 'true';
  event.currentTarget.setAttribute('aria-pressed', String(soundEnabled));
  event.currentTarget.setAttribute('aria-label', soundEnabled ? 'Mute sound' : 'Turn sound on');
  if (soundEnabled) playTone('start');
});

document.addEventListener('keydown', (event) => {
  if (screens.race.classList.contains('hidden') || event.altKey || event.ctrlKey || event.metaKey || !$('#action-panel').classList.contains('hidden')) return;
  const key = event.key.toLowerCase();
  const index = ['a', 'b', 'c', 'd'].indexOf(key);
  if (index >= 0) $('#answer-grid').children[index]?.click();
});
