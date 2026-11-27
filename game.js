export const PACKS = {
  animals: [
    { prompt: 'Which pet says “meow”?', answers: ['A dog', 'A cat', 'A duck', 'A fish'], correct: 1 },
    { prompt: 'Which animal says “moo”?', answers: ['A cow', 'A horse', 'A sheep', 'A frog'], correct: 0 },
    { prompt: 'What is the baby of a dog called?', answers: ['A kitten', 'A chick', 'A puppy', 'A cub'], correct: 2 },
    { prompt: 'Which animal can fly?', answers: ['A turtle', 'A bird', 'A rabbit', 'A fish'], correct: 1 },
    { prompt: 'What color is a polar bear?', answers: ['Green', 'Brown', 'White', 'Blue'], correct: 2 },
    { prompt: 'Which animal lives in water?', answers: ['A lion', 'A fish', 'A sheep', 'A fox'], correct: 1 },
    { prompt: 'Which animal is very tall?', answers: ['A giraffe', 'A mouse', 'A frog', 'A cat'], correct: 0 },
    { prompt: 'What does a rabbit like to eat?', answers: ['Carrots', 'Cake', 'Cheese', 'Bread'], correct: 0 },
    { prompt: 'Which animal has a long trunk?', answers: ['A tiger', 'An elephant', 'A monkey', 'A bear'], correct: 1 },
    { prompt: 'Which animal has feathers and can fly?', answers: ['A bird', 'A fish', 'A horse', 'A duck'], correct: 0 },
  ],
  food: [
    { prompt: 'Which fruit grows on a tree and can be red or green?', answers: ['An orange', 'An apple', 'A grape', 'A pear'], correct: 1 },
    { prompt: 'Which food is yellow and monkeys like it?', answers: ['A banana', 'A tomato', 'A carrot', 'A plum'], correct: 0 },
    { prompt: 'What do you drink when you are thirsty?', answers: ['Water', 'Rice', 'Bread', 'Cheese'], correct: 0 },
    { prompt: 'Which one is a vegetable?', answers: ['A cake', 'An onion', 'A cookie', 'A banana'], correct: 1 },
    { prompt: 'What do you put on bread?', answers: ['Butter', 'Soup', 'Juice', 'Pasta'], correct: 0 },
    { prompt: 'Which fruit is small and purple?', answers: ['A lemon', 'A plum', 'A melon', 'A peach'], correct: 1 },
    { prompt: 'What do we eat for breakfast?', answers: ['Cereal', 'A shoe', 'A pencil', 'A ball'], correct: 0 },
    { prompt: 'Which food is cold and sweet?', answers: ['Ice cream', 'A potato', 'A sandwich', 'An egg'], correct: 0 },
    { prompt: 'Which food is made from milk and goes on pizza?', answers: ['Chicken', 'Cheese', 'Chips', 'Cherry'], correct: 1 },
    { prompt: 'Which drink comes from an orange?', answers: ['Milk', 'Tea', 'Orange juice', 'Lemonade'], correct: 2 },
  ],
  school: [
    { prompt: 'What do you write with?', answers: ['A pencil', 'A plate', 'A shoe', 'A spoon'], correct: 0 },
    { prompt: 'Where do you read a book?', answers: ['In the library', 'In the fridge', 'In the bath', 'In a tree'], correct: 0 },
    { prompt: 'Which one is a school subject?', answers: ['Math', 'Lunch', 'Window', 'Summer'], correct: 0 },
    { prompt: 'What has pages and can tell you a story?', answers: ['A desk', 'A book', 'A bag', 'A door'], correct: 1 },
    { prompt: 'What do you put your books in?', answers: ['A backpack', 'A bowl', 'A sock', 'A cup'], correct: 0 },
    { prompt: 'Which thing can you use to erase?', answers: ['An eraser', 'A ruler', 'A crayon', 'A notebook'], correct: 0 },
    { prompt: 'What do you sit on in class?', answers: ['A chair', 'A cloud', 'A sandwich', 'A pencil'], correct: 0 },
    { prompt: 'Which one is a color?', answers: ['Purple', 'Paper', 'Teacher', 'Pencil'], correct: 0 },
    { prompt: 'What tells you the time?', answers: ['A clock', 'A book', 'A board', 'A bag'], correct: 0 },
    { prompt: 'Who helps children learn at school?', answers: ['A student', 'A teacher', 'A friend', 'A player'], correct: 1 },
  ],
  colors: [
    { prompt: 'What color is the sky on a sunny day?', answers: ['Blue', 'Pink', 'Brown', 'Black'], correct: 0 },
    { prompt: 'What color do you get from red and yellow?', answers: ['Orange', 'Green', 'Purple', 'Blue'], correct: 0 },
    { prompt: 'Which thing is usually green?', answers: ['A leaf', 'A strawberry', 'A lemon', 'A cloud'], correct: 0 },
    { prompt: 'What color is a stop sign?', answers: ['Red', 'White', 'Blue', 'Yellow'], correct: 0 },
    { prompt: 'What color is a banana when it is ripe?', answers: ['Yellow', 'Purple', 'Silver', 'Green'], correct: 0 },
    { prompt: 'What color are most school buses?', answers: ['Yellow', 'Pink', 'Black', 'Purple'], correct: 0 },
    { prompt: 'Which one is usually white?', answers: ['A cloud', 'A carrot', 'A leaf', 'A grape'], correct: 0 },
    { prompt: 'What color do you get from blue and yellow?', answers: ['Green', 'Orange', 'Pink', 'Brown'], correct: 0 },
    { prompt: 'Which thing can be brown?', answers: ['A teddy bear', 'A blueberry', 'A lemon', 'A snowflake'], correct: 0 },
    { prompt: 'What color is a fire truck?', answers: ['Blue', 'Red', 'Grey', 'Green'], correct: 1 },
  ],
};

export function shuffledQuestions(pack, count, random = Math.random) {
  if (!Array.isArray(pack) || pack.length === 0) throw new Error('Question pack is empty.');
  const deck = [...pack];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return Array.from({ length: count }, (_, i) => {
    const question = deck[i % deck.length];
    const answers = question.answers.map((text, index) => ({ text, index }));
    for (let answerIndex = answers.length - 1; answerIndex > 0; answerIndex -= 1) {
      const j = Math.floor(random() * (answerIndex + 1));
      [answers[answerIndex], answers[j]] = [answers[j], answers[answerIndex]];
    }
    return {
      ...question,
      answers: answers.map((answer) => answer.text),
      correct: answers.findIndex((answer) => answer.index === question.correct),
    };
  });
}

export function createRace({ names, length, pack, random = Math.random }) {
  const rounds = Number(length);
  if (!Array.isArray(names) || names.length !== 2 || names.some((name) => !String(name).trim())) throw new Error('Two team names are required.');
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 8) throw new Error('Race length must be between 1 and 8 rounds.');
  const questions = shuffledQuestions(pack, rounds * 2, random);
  return {
    names: names.map((name) => String(name).trim()),
    length: rounds,
    questions,
    scores: [0, 0],
    streaks: [0, 0],
    currentQuestion: 0,
    winner: null,
    answered: false,
  };
}

export function answerQuestion(race, answerIndex) {
  if (!race || race.winner !== null || race.answered) throw new Error('This question has already been answered.');
  const question = race.questions[race.currentQuestion];
  if (!question || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= question.answers.length) throw new Error('Choose a valid answer.');
  const team = race.currentQuestion % 2;
  const correct = answerIndex === question.correct;
  race.answered = true;
  if (correct) {
    race.streaks[team] += 1;
    race.scores[team] += race.streaks[team] % 3 === 0 ? 150 : 100;
    if (race.scores[team] >= race.length * 100) race.winner = team;
  } else {
    race.streaks[team] = 0;
  }
  const streak = race.streaks[team];
  return { correct, team, streak, points: correct ? (streak % 3 === 0 ? 150 : 100) : 0, winner: race.winner, correctAnswer: question.answers[question.correct] };
}

export function advanceQuestion(race) {
  if (!race || !race.answered || race.winner !== null) return false;
  race.currentQuestion += 1;
  race.answered = false;
  return race.currentQuestion < race.questions.length;
}
