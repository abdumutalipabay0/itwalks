/* Every word of the page, in two languages, and the names of the creatures. A new language is one more column.  (MIT)
   */
export const WORDS = {
  title: [['Draw a creature.', 'It learns to walk.'], ['Нарисуй зверя.', 'Он научится ходить.']],
  // ---- while drawing: one short sentence at a time
  demo: ['Just start drawing.', 'Просто начни рисовать.'],
  first: ['Draw a body first. One line around, like a potato.', 'Сначала тело. Одна линия по кругу, как картошка.'],
  legs: ['Now the legs. Start at the body and go down.', 'Теперь ноги. Начни от тела и веди вниз.'],
  twin: [
    'The same leg is now on the far side too. Draw one more leg.',
    'С другой стороны появилась такая же нога. Нарисуй ещё одну.'
  ],
  more: ['Give it a tail, ears or spots. Or let it learn now.', 'Добавь хвост, уши или пятна. Или пусть уже учится.'],
  gift: ['It is ready. Let it learn.', 'Он готов. Пусть учится.'],
  lent: ['It has no legs, so the marker draws two.', 'У него нет ног, поэтому фломастер рисует две.'],
  full: [
    'That is all the ink there is. Undo a line to draw another one.',
    'Чернила кончились. Отмени одну линию, чтобы нарисовать другую.'
  ], last: ['Back to the last one', 'Вернуться к прошлому'],
  wait: ['One moment. The physics is still loading.', 'Одну минуту. Физика ещё загружается.'],
  undo: ['Undo', 'Отменить'], clear: ['Start again', 'Сначала'], any: ['Surprise me', 'Удиви меня'],
  go: ['Let it learn', 'Пусть учится'],
  colours: [
    ['red', 'yellow', 'green', 'blue', 'pink', 'brown'],
    ['красный', 'жёлтый', 'зелёный', 'синий', 'розовый', 'коричневый']
  ],
  // ---- while it learns
  try: [n => `Try ${n}.`, n => `Попытка ${n}.`], best: [m => `Best so far: ${m} m.`, m => `Лучшая пока: ${m} м.`],
  m: ['m', 'м'], enough: ['Good enough', 'Хватит'],
  metres: ['That is how far it gets in 5 seconds.', 'Столько он проходит за 5 секунд.'],
  slowly: [
    'This computer draws 3D pictures slowly. Everything works, it only takes longer.',
    'Этот компьютер медленно рисует трёхмерные картинки. Всё работает, просто дольше.'
  ], failed: [['This one', 'cannot walk yet.'], ['Этот пока', 'не умеет ходить.']],
  change: ['Change the drawing', 'Изменить рисунок'], again: ['Try once more', 'Ещё раз'],
  // ---- it walks
  keys: ['Steer with the arrow keys.', 'Управляй стрелками.'],
  thumb: ['Steer with your thumb.', 'Управляй большим пальцем.'],
  straight: ['It only walks straight ahead. Throw a ball at it.', 'Он ходит только прямо. Брось в него мяч.'],
  hit: [
    ['Click the creature to throw a ball at it.', 'Tap the creature to throw a ball at it.'],
    ['Щёлкни по зверю, и в него полетит мяч.', 'Нажми на зверя, и в него полетит мяч.']
  ], pins: ['Can you knock over all six pins?', 'Сможешь сбить все шесть кеглей?'],
  strike: [s => `All six are down after ${s} seconds.`, s => `Все шесть упали за ${s} секунды.`],
  early: ['It still falls often. Let it practise a little more.', 'Он ещё часто падает. Пусть немного потренируется.'],
  ball: ['Throw a ball', 'Бросить мяч'], link: ['Copy the link', 'Копировать ссылку'],
  send: ['Send the link', 'Отправить ссылку'], copied: ['Copied', 'Скопировано'],
  inbar: [
    'This browser did not let the page copy. The link is in the address bar.',
    'Браузер не дал странице скопировать ссылку. Она стоит в адресной строке.'
  ], duel: ['Race it against the last one', 'Гонка с прошлым'], video: ['Save a video', 'Сохранить видео'],
  other: ['Draw another one', 'Нарисовать ещё'], practise: ['Let it practise more', 'Пусть ещё потренируется'],
  print: ['Print it', 'Напечатать'], name: ['Its name. You can change it.', 'Его имя. Его можно изменить.'],
  ways: [['forward', 'left', 'stop', 'right'], ['вперёд', 'налево', 'стоять', 'направо']],
  pad: ['Steer', 'Управление'], beat: ['Draw one that beats it', 'Нарисуй того, кто его обгонит'],
  beatHint: [
    'Draw yours. Then the two of them race over 5 metres.', 'Нарисуй своего. Потом они побегут наперегонки 5 метров.'
  ],
  // ---- race
  race: ['Race over 5 m.', 'Гонка на 5 м.'],
  ready: [['Ready.', 'Steady.', 'Go!'], ['На старт.', 'Внимание.', 'Марш!']],
  won: [
    (a, s) => [`${a} wins.`, `It was ${s} seconds faster.`], (a, s) => [`Победа: ${a}.`, `Быстрее на ${s} секунды.`]
  ], close: [a => [`${a} wins.`, 'It was very close.'], a => [`Победа: ${a}.`, 'Разница была совсем маленькая.']],
  alone: [a => [`${a} wins.`, 'The other one is still on its way.'], a => [`Победа: ${a}.`, 'Второй ещё в пути.']],
  nobody: [['Nobody got there.', 'Nobody wins.'], ['Никто не дошёл.', 'Никто и не победил.']],
  way: [(a, m) => `${a}: ${m} m`, (a, m) => `${a}: ${m} м`], rematch: ['Race again', 'Ещё раз'],
  walk: ['Just walk', 'Просто гулять'],
  // ---- video
  filming: ['Recording 8 seconds.', 'Записываю 8 секунд.'], tall: ['Upright', 'Вертикально'], wide: ['Wide', 'Широко'],
  share: ['Send the video', 'Отправить видео'], save: ['Save the file', 'Сохранить файл'],
  done: ['The video is ready.', 'Видео готово.'],
  nofilm: ['This browser cannot record a video of the page.', 'Этот браузер не умеет записывать видео со страницы.'],
  back: ['Back', 'Назад'],
  hidden: [
    'The recording stopped because this page was in the background. Please try again.',
    'Запись остановилась, потому что страница была в фоне. Попробуй ещё раз.'
  ],
  // ---- around it
  made: ['Made with itwalks. The code is free.', 'Сделано с itwalks. Код открыт.'],
  star: ['Star it on GitHub', 'Поставить звезду на GitHub'], source: ['Source', 'Код'],
  how: ['How does it learn?', 'Как он учится?'], close: ['Close', 'Закрыть'],
  answer: [
    [
      'The computer tries thousands of walking rhythms in a physics simulation. A rhythm says when each leg moves and how far.',
      'It starts with weak versions of a few common rhythms. It keeps those that get far without falling, changes them a little and tries again.',
      'The creature cannot see. Its eyes are only for show. It only feels how its body leans and which way it is turned.',
      'Your drawing stays in this browser. If you copy the link, the drawing and the walk are inside the link. The physics program is called MuJoCo and is loaded from cdn.jsdelivr.net.'
    ],
    [
      'Компьютер пробует тысячи ритмов ходьбы в физической симуляции. Ритм говорит, когда двигается каждая нога и как далеко.',
      'Сначала он берёт слабые версии нескольких обычных ритмов. Он оставляет те, с которыми зверь уходит далеко и не падает, немного меняет их и пробует снова.',
      'Зверь ничего не видит. Глаза у него только для красоты. Он чувствует лишь, как наклонено его тело и куда он повёрнут.',
      'Рисунок остаётся в этом браузере. Если скопировать ссылку, рисунок и походка будут внутри ссылки. Физику считает программа MuJoCo, она загружается с cdn.jsdelivr.net.'
    ]
  ],
  badlink: ['This link is damaged. Here is an empty sheet instead.', 'Ссылка повреждена. Вот чистый лист вместо неё.'],
  offline: [
    'The physics could not be loaded. Are you online? Try again in a moment.',
    'Физика не загрузилась. Есть ли интернет? Попробуй ещё раз чуть позже.'
  ],
  unloaded: [
    'A part of this page did not load. Are you online? Reload the page and try again.',
    'Часть страницы не загрузилась. Есть ли интернет? Обнови страницу и попробуй ещё раз.'
  ],
  nogl: [
    'Your browser cannot show 3D pictures (WebGL2 is missing or switched off). Please try another browser.',
    'Твой браузер не показывает трёхмерную графику (WebGL2 нет или он выключен). Попробуй другой браузер.'
  ],
  board: [
    'A sheet to draw on. With a keyboard: choose "Surprise me", then "Let it learn".',
    'Лист для рисования. С клавиатуры: выбери «Удиви меня», потом «Пусть учится».'
  ]
}
export const LANGS = ['en', 'ru']
export const words = lang => {
  const i = /^ru/i.test(lang) ? 1 : 0
  return Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, v[i]]))
}

// ---- names: a title and a thing, and some things fit some bodies
const TITLES = {
  en: ['Sergeant', 'Professor', 'Captain', 'Doctor', 'Uncle', 'Aunt', 'Sir', 'Baron', 'Agent', 'Grandpa', 'Little',
    'Mister', 'Madame', 'King', 'Chef', 'Admiral'],
  ru: ['Сержант', 'Профессор', 'Капитан', 'Доктор', 'Дядя', 'Барон', 'Агент', 'Мистер', 'Король', 'Шеф', 'Граф',
    'Товарищ', 'Дедушка', 'Месье']
}
const THINGS = {
  long: {
    en: ['Sausage', 'Baguette', 'Noodle', 'Pickle', 'Banana', 'Eclair'],
    ru: ['Сосиска', 'Багет', 'Батон', 'Огурец', 'Кабачок', 'Эклер']
  },
  tall: {
    en: ['Antenna', 'Asparagus', 'Pepper Mill', 'Lamp Post', 'Leek', 'Noodle'],
    ru: ['Антенна', 'Сельдерей', 'Фонарь', 'Лапша', 'Бамбук', 'Телеграф']
  },
  round: {
    en: ['Dumpling', 'Turnip', 'Potato', 'Meatball', 'Pumpkin', 'Bun'],
    ru: ['Пельмень', 'Редис', 'Картофан', 'Пончик', 'Тефтель', 'Колобок']
  },
  many: {
    en: ['Spaghetti', 'Umbrella', 'Chandelier', 'Trousers', 'Hairbrush'],
    ru: ['Макарон', 'Зонтик', 'Канделябр', 'Расчёска', 'Штаны']
  },
  any: {
    en: ['Waffle', 'Button', 'Biscuit', 'Pancake', 'Muffin', 'Teapot', 'Marmalade', 'Sock', 'Pudding', 'Crumb',
      'Toast', 'Radish', 'Kettle', 'Mustard'],
    ru: ['Вафля', 'Сухарик', 'Блинчик', 'Чайник', 'Носок', 'Пирожок', 'Ватрушка', 'Бублик', 'Кисель', 'Тапок',
      'Самовар', 'Изюм', 'Пряник', 'Валенок']
  }
}
/** A funny name that fits the body a little. facts: from shape(). pick: a number from 0 to 1. */
export function nameFor(lang, facts, pick = Math.random) {
  const l = /^ru/i.test(lang) ? 'ru' : 'en'
  const of = a => a[Math.floor(pick() * a.length)]
  const kind = facts.feet > 5
    ? 'many'
    : facts.length > 1.8 * facts.height
    ? 'long'
    : facts.height > 1.35 * facts.length ? 'tall' : facts.feet < 3 || facts.body > .05 ? 'round' : 'any'
  return `${of(TITLES[l])} ${of(THINGS[pick() < .7 ? kind : 'any'][l])}`
}
