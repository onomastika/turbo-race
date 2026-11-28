import { PACKS, createRace, answerQuestion, availableActions, takeAction } from './game.js?v=classroom-compat-3';

import { AnimationClock, RacerAnimator, animationPlan, resultPlan, loadRacerArt } from './racer-animation.js?v=animation-v1-2';

const $ = (selector) => document.querySelector(selector);
const screens = { setup: $('#setup-screen'), race: $('#race-screen'), result: $('#result-screen') };
const topicSelect = $('#topic-select');
const teamColors = [
  { name: 'Pikachu Crew', label: '⚡', color: '#eebd27', pokemon: 'assets/pokemon-pikachu.svg' },
  { name: 'Charmander Crew', label: '🔥', color: '#ef7446', pokemon: 'assets/pokemon-charmander.svg' },
  { name: 'Bulbasaur Crew', label: '🌿', color: '#55a972', pokemon: 'assets/pokemon-bulbasaur.svg' },
  { name: 'Squirtle Crew', label: '💧', color: '#48a8cf', pokemon: 'assets/pokemon-squirtle.svg' },
];
const teamNameDrafts = teamColors.map((team) => team.name);
let teamCount = 2;
let teamInputs = [];
let laneNames = [];
let positions = [];
let goals = [];
let energies = [];
let shields = [];
let progress = [];
let racers = [];
let selectedLength = 18;
let race = null;
let soundEnabled = true;
let audioContext;
let laneRoads = [];
let racerArt = null;
let activeArt = null;
let laneAnimators = [];
let podiumAnimators = [];
let animationClock = null;
let generation = 0;
const pendingTimers = new Set();

function schedule(callback, ms) {
  const current = generation;
  const timer = window.setTimeout(() => {
    pendingTimers.delete(timer);
    if (generation === current) callback();
  }, ms);
  pendingTimers.add(timer);
}
function invalidateRaceTimers() {
  generation++;
  for (const timer of pendingTimers) clearTimeout(timer);
  pendingTimers.clear();
}
function clearAnimators(players) {
  players.forEach(player => player?.destroy());
  players.length = 0;
}
function setLaneVisibility(visible) {
  laneAnimators.forEach(player => player?.setVisible(visible));
}
function mountRacer(element, index, label, players, className) {
  if (!activeArt) return element;
  const wrapper = document.createElement('div');
  wrapper.className = className + ' racer-art';
  wrapper.setAttribute('role', 'img');
  wrapper.setAttribute('aria-label', label);
  const player = new RacerAnimator(wrapper, activeArt.racers[index], activeArt.url, animationClock, { idlePhaseMs: index * 173 });
  players[index] = player;
  return wrapper;
}

// Load and decode all approved fallback images without delaying game startup.
// In an incomplete draft, preserve the existing UI rather than display broken images.
loadRacerArt().then(art => {
  if (!art) return;
  racerArt = art;
  const names = ['Electric Crew', 'Fire Crew', 'Nature Crew', 'Water Crew'];
  teamColors.forEach((team, index) => {
    if (teamNameDrafts[index] === team.name) teamNameDrafts[index] = names[index];
    team.name = names[index];
  });
  if (!screens.setup.classList.contains('hidden')) renderTeamFields();
  document.querySelectorAll('.hero-pokemon').forEach((img, i) => {
    if (!art.racers[i]) return;
    img.src = new URL(art.racers[i].poster, art.url).href;
    img.classList.add('racer-art-hero');
  });
}).catch(() => {});

function renderTeamFields() {
  const fields = $('#team-fields');
  fields.replaceChildren();
  teamInputs = teamColors.slice(0, teamCount).map((team, index) => {
    const wrapper = document.createElement('div');
    const label = document.createElement('label'); label.className = 'field-label'; label.htmlFor = `team-${index + 1}`; label.textContent = `TEAM ${index + 1}`;
    const inputWrap = document.createElement('div'); inputWrap.className = `team-input team-color-${index + 1}`;
    const emoji = document.createElement('span'); emoji.className = 'team-emoji'; emoji.textContent = team.label;
    const input = document.createElement('input'); input.id = `team-${index + 1}`; input.maxLength = 16; input.value = teamNameDrafts[index]; input.autocomplete = 'off'; input.setAttribute('aria-label', `Team ${index + 1} name`);
    input.addEventListener('input', () => { teamNameDrafts[index] = input.value; });
    inputWrap.append(emoji, input); wrapper.append(label, inputWrap); fields.append(wrapper);
    return input;
  });
  fields.dataset.teams = String(teamCount);
}

function makeTrackLane(team, index) {
  const lane = document.createElement('div');
  lane.className = `track-lane team-lane team-color-${index + 1}`;
  lane.style.setProperty('--team-color', teamColors[index].color);
  lane.innerHTML = `<div class="lane-label"><span class="lane-dot"></span><span class="lane-name"></span><span class="shield-badge hidden" title="Shield ready" aria-label="Shield ready">🛡️</span></div><div class="lane-road"><div class="progress-fill"></div><img class="race-monster" alt="Pokémon racer" /></div><div class="lane-score"><div class="position-readout"><strong>0</strong><small>/ <span>${race.length}</span></small></div><span class="energy-readout" title="Action energy">⚡ <b>0</b></span></div>`;
  lane.querySelector('.lane-name').textContent = team;
  const racer = lane.querySelector('.race-monster'); racer.src = teamColors[index].pokemon; racer.alt = `${team} Pokémon racer`;
  const mounted = mountRacer(racer, index, team + ' elemental racer', laneAnimators, 'race-monster');
  if (mounted !== racer) racer.replaceWith(mounted);
  $('#track-lanes').append(lane);
}

function renderTrackLanes() {
  clearAnimators(laneAnimators);
  const container = $('#track-lanes'); container.replaceChildren();
  race.names.forEach(makeTrackLane);
  laneNames = [...container.querySelectorAll('.lane-name')];
  positions = [...container.querySelectorAll('.position-readout strong')];
  goals = [...container.querySelectorAll('.position-readout small span')];
  energies = [...container.querySelectorAll('.energy-readout b')];
  shields = [...container.querySelectorAll('.shield-badge')];
  progress = [...container.querySelectorAll('.progress-fill')];
  racers = [...container.querySelectorAll('.race-monster')];
  laneRoads = [...container.querySelectorAll('.lane-road')];
  container.dataset.teams = String(race.names.length);
}

renderTeamFields();
$('#compat-message').classList.add('hidden');

function showScreen(name) {
  if (name !== 'race') {
    invalidateRaceTimers();
    clearAnimators(laneAnimators);
  }
  if (name !== 'result') clearAnimators(podiumAnimators);
  if (name === 'setup') {
    animationClock?.destroy();
    animationClock = null;
    activeArt = null;
    renderTeamFields();
  }
  Object.entries(screens).forEach(([key, screen]) => screen.classList.toggle('hidden', key !== name));
  if (name !== 'race') {
    document.body.classList.remove('projector-mode');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }
  if (name === 'race') $('#question-prompt').focus({ preventScroll: true });
}

function playTone(type) {
  if (!soundEnabled) return;
  try {
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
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
    progress[team].style.backgroundColor = teamColors[team].color;
    racers[team].style.left = `max(0px, min(calc(${percent}% - 1px), calc(100% - var(--racer-width))))`;
  });
  const round = Math.floor(race.currentQuestion / race.names.length) + 1;
  $('#round-label').textContent = `ROUND ${Math.min(round, race.rounds)} OF ${race.rounds}`;
  const actionTurnFinished = $('#race-board').classList.contains('mode-actions') && !race.pendingAnswer;
  const activeTeam = race.pendingAnswer ? race.pendingAnswer.team : (actionTurnFinished ? (race.currentQuestion - 1 + race.names.length) % race.names.length : race.currentQuestion % race.names.length);
  // Presentation only: derive highlights and the six-segment energy meter from race state.
  laneNames.forEach((name, team) => name.closest('.track-lane').classList.toggle('comic-active-team', team === activeTeam));
  $('#comic-round').textContent = $('#round-label').textContent;
  const meter = $('.comic-energy-scale');
  [...meter.children].forEach((segment, i) => segment.setAttribute('data-filled', String(i < race.energy[activeTeam])));
  $('#streak-value').textContent = race.streaks[activeTeam];
  $('#active-energy').textContent = race.energy[activeTeam];
  $('#race-stage-turn-name').textContent = `${race.names[activeTeam].toLocaleUpperCase()} · CHOOSE A MOVE`;
  $('.race-stage-turn .turn-dot').style.background = teamColors[activeTeam].color;
}

function renderQuestion() {
  setLaneVisibility(false);
  if (race.winner !== null || race.currentQuestion >= race.questions.length) return finishRace();
  const question = race.questions[race.currentQuestion];
  $('#race-fit-frame').classList.remove('comic-actions');
  $('#race-board').classList.add('mode-question');
  $('#race-board').classList.remove('mode-actions');
  $('#race-stage-turn').classList.add('hidden');
  const team = race.currentQuestion % race.names.length;
  $('#turn-name').textContent = `${race.names[team].toLocaleUpperCase()}' TURN`;
  $('.turn-indicator .turn-dot').style.background = teamColors[team].color;
  $('#question-count').textContent = `QUESTION ${race.currentQuestion + 1} / ${race.questions.length}`;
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
  if (!race || race.answered || screens.race.classList.contains('hidden')) return;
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
  schedule(renderActions, 500);
}

function renderActions() {
  setLaneVisibility(true);
  $('#race-board').classList.remove('mode-question');
  $('#race-fit-frame').classList.add('comic-actions');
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
    const detail = document.createElement('span'); detail.className = 'action-detail'; detail.textContent = activeArt ? action.detail.replace('Pokémon', 'racer') : action.detail;
    button.append(heading, detail);
    if (action.risky) {
      const risky = document.createElement('span'); risky.className = 'risk-label'; risky.textContent = 'HIGH RISK';
      button.append(risky);
    }
    if (action.id === 'oil') {
      const target = document.createElement('span'); target.className = 'action-target'; target.textContent = `Target: ${race.names[oilTargetFor(race.pendingAnswer.team)]}`;
      button.append(target);
    }
    if (action.id === 'shield' && race.shields[race.pendingAnswer.team] > 0) {
      const ready = document.createElement('span'); ready.className = 'action-target'; ready.textContent = 'Already protected';
      button.append(ready);
    }
    button.addEventListener('click', () => chooseAction(action.id));
    grid.append(button);
  });
}

function oilTargetFor(team) {
  return race.names.map((_, index) => index).filter((index) => index !== team)
    .reduce((leader, index) => race.positions[index] > race.positions[leader] ? index : leader);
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

function animateAction(result, before) {
  if (activeArt) {
    for (const plan of animationPlan(result, before)) {
      const player = laneAnimators[plan.team];
      if (!player) continue;
      player.play(plan.clip, { durationMs: plan.durationMs || null, restart: true });
      const road = laneRoads[plan.team];
      if (plan.delta > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        road.classList.add('race-running');
        schedule(() => road.classList.remove('race-running'), plan.durationMs);
      }
      if (plan.effect === 'shield') {
        road.classList.add('racer-shield-confirmed');
        schedule(() => road.classList.remove('racer-shield-confirmed'), 600);
      }
    }
    return;
  }
  const runner = (team, className) => {
    const racer = racers[team];
    const road = laneRoads[team];
    racer.classList.remove(className);
    road.classList.remove('race-running');
    void racer.offsetWidth;
    racer.classList.add(className);
    road.classList.add('race-running');
    schedule(() => {
      racer.classList.remove(className);
      road.classList.remove('race-running');
    }, 1500);
  };
  if (['accelerate', 'nitro', 'redline'].includes(result.action)) {
    runner(result.team, `action-${result.action}${result.roll ? `-${result.roll}` : ''}`);
  }
  if (result.action === 'oil' && !result.blocked) runner(result.opponent, 'action-slip');
  if (result.action === 'oil' && result.blocked) shields[result.opponent].classList.add('shield-flash');
  if (result.action === 'shield') shields[result.team].classList.add('shield-flash');
  schedule(() => shields.forEach((badge) => badge.classList.remove('shield-flash')), 900);
}

function chooseAction(actionId) {
  if (!race?.pendingAnswer || screens.race.classList.contains('hidden')) return;
  const before = [...race.positions];
  const result = takeAction(race, actionId, Math.random, oilTargetFor(race.pendingAnswer.team));
  animateAction(result, before);
  // Decorative UI pulse on the actual affected lane. No timer or rule changes.
  const effectTeam = result.action === 'oil' ? result.opponent : result.team;
  const effectKind = result.action === 'oil' && result.blocked ? 'shield' : result.action === 'redline' ? 'redline-' + result.roll : result.action;
  const effectLane = laneNames[effectTeam].closest('.track-lane');
  effectLane.removeAttribute('data-comic-effect');
  void effectLane.offsetWidth;
  effectLane.setAttribute('data-comic-effect', effectKind);
  window.setTimeout(() => effectLane.removeAttribute('data-comic-effect'), 850);
  $('#action-feedback').textContent = actionMessage(result);
  $('#action-feedback').className = `action-feedback${actionId === 'redline' ? ' action-feedback-risk' : ''}`;
  [...$('#action-grid').children].forEach((button) => { button.disabled = true; });
  if (result.action === 'redline') playTone(result.roll === 'jackpot' ? 'win' : 'wrong');
  else playTone('action');
  updateTrack();
  $('#active-energy').textContent = race.energy[result.team];
  if (race.winner !== null || race.currentQuestion >= race.questions.length) {
    schedule(finishRace, 900);
  } else {
    schedule(renderQuestion, 1400);
  }
}

function finishRace() {
  clearAnimators(podiumAnimators);
  const plans = resultPlan(race.positions, race.winner);
  const winner = race.winner;
  const ranked = race.names.map((name, index) => ({ name, position: race.positions[index], energy: race.energy[index], index })).sort((a, b) => b.position - a.position);
  const tied = winner === -1 || winner === null;
  $('#result-title').textContent = tied ? 'Photo finish!' : 'What a race!';
  $('#result-subtitle').textContent = tied ? `It's a tie at ${ranked[0].position} spaces!` : `${race.names[winner]} take the trophy!`;
  $('#podium').replaceChildren(...ranked.map((team, rank) => {
    const article = document.createElement('div'); article.className = 'podium-card';
    const pokemon = document.createElement('img'); pokemon.className = 'podium-pokemon'; pokemon.src = teamColors[team.index].pokemon; pokemon.alt = '';
    const info = document.createElement('div'); info.className = 'podium-info';
    const title = document.createElement('strong'); title.textContent = team.name;
    const distance = document.createElement('small'); distance.textContent = `${team.position} spaces · ${team.energy} energy left`;
    info.append(title, distance);
    const medal = document.createElement('span'); medal.className = 'podium-medal'; medal.textContent = rank === 0 && !tied ? '🥇' : tied && rank === 0 ? '🏁' : ['🥈', '🥉', '🏅'][Math.min(rank - 1, 2)];
    const racer = mountRacer(pokemon, team.index, team.name + ' elemental racer', podiumAnimators, 'podium-pokemon');
    podiumAnimators[team.index]?.play(plans[team.index].clip, { restart: true });
    article.append(racer, info, medal); return article;
  }));
  showScreen('result');
  if (!tied) playTone('win');
}

function startRace() {
  invalidateRaceTimers();
  clearAnimators(laneAnimators);
  clearAnimators(podiumAnimators);
  animationClock?.destroy();
  activeArt = racerArt;
  animationClock = activeArt ? new AnimationClock() : null;
  const names = teamInputs.map((input, index) => input.value.trim() || `Team ${index + 1}`);
  try { race = createRace({ names, length: selectedLength, pack: PACKS[topicSelect.value] }); }
  catch (error) { $('#hero-title').setAttribute('aria-label', error.message); return; }
  renderTrackLanes();
  showScreen('race'); renderQuestion(); playTone('start');
}

$('.length-buttons').addEventListener('click', (event) => {
  const button = event.target.closest('[data-length]');
  if (!button) return;
  selectedLength = Number(button.dataset.length);
  const selected = $('.length-button.selected');
  if (selected) selected.classList.remove('selected');
  button.classList.add('selected');
});
$('.player-count-buttons').addEventListener('click', (event) => {
  const button = event.target.closest('[data-players]');
  if (!button) return;
  teamCount = Number(button.dataset.players);
  document.querySelectorAll('.player-count-button').forEach((option) => {
    const selected = option === button;
    option.classList.toggle('selected', selected);
    option.setAttribute('aria-pressed', String(selected));
  });
  renderTeamFields();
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
  if (index >= 0 && $('#answer-grid').children[index]) $('#answer-grid').children[index].click();
});
