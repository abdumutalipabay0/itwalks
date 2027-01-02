/* Every word of the page, in two languages, and the names of the creatures. A new language is one more column.  (MIT) */
export const WORDS = {
  title: [['Draw a creature.', 'It learns to walk.'], ['Нарисуй зверя.', 'Он научится ходить.']],
  // ---- while drawing: one short sentence at a time
  demo: ['Just start drawing.', 'Просто начни рисовать.'],
  first: ['Draw a body first. One line around, like a potato.', 'Сначала тело. Одна линия по кругу, как картошка.'],
  legs: ['Now the legs. Start at the body and go down.', 'Теперь ноги. Начни от тела и веди вниз.'],
  twin: ['Its other side got the same leg. Draw one more.', 'С другой стороны появилась такая же нога. Нарисуй ещё одну.'],
  more: ['Give it a tail, ears or spots. Or let it learn now.', 'Добавь хвост, уши или пятна. Или пусть уже учится.'],
  wait: ['One moment. The physics is still loading.', 'Одну минуту. Физика ещё загружается.'],
  undo: ['Undo', 'Отменить'], clear: ['Start again', 'Сначала'], any: ['Surprise me', 'Удиви меня'], go: ['Let it learn', 'Пусть учится'],
  colours: [['red', 'yellow', 'green', 'blue', 'pink', 'brown'], ['красный', 'жёлтый', 'зелёный', 'синий', 'розовый', 'коричневый']],
  // ---- while it learns
  try: [n => `Try ${n}.`, n => `Попытка ${n}.`], best: [m => `Best so far: ${m} m.`, m => `Лучшая пока: ${m} м.`], m: ['m', 'м'], enough: ['Good enough', 'Хватит'],
  failed: [['This one', 'cannot walk yet.'], ['Этот пока', 'не умеет ходить.']],
  change: ['Change the drawing', 'Изменить рисунок'], again: ['Try once more', 'Ещё раз'],
  // ---- it walks
  keys: ['Steer with the arrow keys.', 'Управляй стрелками.'], thumb: ['Steer with your thumb.', 'Управляй большим пальцем.'], straight: ['It only walks straight ahead. Throw a ball at it.', 'Он ходит только прямо. Брось в него мяч.'],
  hit: ['Tap the creature to throw a ball at it.', 'Нажми на зверя, и в него полетит мяч.'],
  early: ['It still falls often. Let it practise a little more.', 'Он ещё часто падает. Пусть немного потренируется.'],
  ball: ['Throw a ball', 'Бросить мяч'], link: ['Copy the link', 'Копировать ссылку'], copied: ['Copied', 'Скопировано'], video: ['Save a video', 'Сохранить видео'], other: ['Draw another one', 'Нарисовать ещё'], practise: ['Let it practise more', 'Пусть ещё потренируется'], print: ['Print it', 'Напечатать'],
  name: ['Its name. You can change it.', 'Его имя. Его можно изменить.'], ways: [['forward', 'left', 'stop', 'right'], ['вперёд', 'налево', 'стоять', 'направо']], pad: ['Steer', 'Управление'],
  beat: ['Draw one that beats it', 'Нарисуй того, кто его обгонит'], beatHint: ['Draw yours. Then the two of them race over 5 metres.', 'Нарисуй своего. Потом они побегут наперегонки 5 метров.'],
  // ---- race
  race: ['Race over 5 m.', 'Гонка на 5 м.'], ready: [['Ready.', 'Steady.', 'Go!'], ['На старт.', 'Внимание.', 'Марш!']], won: [(a, s) => [`${a} wins.`, `It was ${s} seconds faster.`], (a, s) => [`Победа: ${a}.`, `Быстрее на ${s} секунды.`]], close: [a => [`${a} wins.`, 'It was very close.'], a => [`Победа: ${a}.`, 'Разница была совсем маленькая.']], alone: [a => [`${a} wins.`, 'The other one is still on its way.'], a => [`Победа: ${a}.`, 'Второй ещё в пути.']], nobody: [['Nobody got there.', 'So it is a draw.'], ['Никто не дошёл.', 'Значит, ничья.']], way: [(a, m) => `${a}: ${m} m`, (a, m) => `${a}: ${m} м`], rematch: ['Race again', 'Ещё раз'], walk: ['Just walk', 'Просто гулять'],
  // ---- video
  filming: ['Recording 7 seconds.', 'Записываю 7 секунд.'], tall: ['Upright', 'Вертикально'], wide: ['Wide', 'Широко'], share: ['Send the video', 'Отправить видео'], save: ['Save the file', 'Сохранить файл'], done: ['The video is ready.', 'Видео готово.'], nofilm: ['This browser cannot record a video of the page.', 'Этот браузер не умеет записывать видео со страницы.'], back: ['Back', 'Назад'],
  // ---- around it
  made: ['Made with itwalks. The code is free.', 'Сделано с itwalks. Код открыт.'], star: ['Star it on GitHub', 'Поставить звезду на GitHub'], source: ['Source', 'Код'],
  badlink: ['This link is damaged. Here is an empty sheet instead.', 'Ссылка повреждена. Вот чистый лист вместо неё.'], offline: ['The physics could not be loaded. Are you online? Try again in a moment.', 'Физика не загрузилась. Есть ли интернет? Попробуй ещё раз чуть позже.'],
  nogl: ['Your browser cannot show 3D pictures (WebGL2 is missing or switched off). It works in a current Chrome, Safari, Edge or Firefox.', 'Твой браузер не показывает трёхмерную графику (WebGL2 нет или он выключен). В новых Chrome, Safari, Edge и Firefox всё работает.'],
  board: ['A sheet to draw on. With a keyboard: choose "Surprise me", then "Let it learn".', 'Лист для рисования. С клавиатуры: выбери «Удиви меня», потом «Пусть учится».']
}
export const LANGS = ['en', 'ru']
export const words = lang => { const i = /^ru/i.test(lang) ? 1 : 0; return Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, v[i]])) }

// ---- names: a title and a thing, and some things fit some bodies
const TITLES = {en: ['Sergeant', 'Professor', 'Captain', 'Doctor', 'Uncle', 'Aunt', 'Sir', 'Baron', 'Agent', 'Grandpa', 'Little', 'Mister', 'Madame', 'King', 'Chef', 'Saint'], ru: ['Сержант', 'Профессор', 'Капитан', 'Доктор', 'Дядя', 'Барон', 'Агент', 'Мистер', 'Король', 'Шеф', 'Граф', 'Товарищ', 'Дедушка', 'Месье']}
const THINGS = {
  long: {en: ['Sausage', 'Baguette', 'Noodle', 'Pickle', 'Banana', 'Eclair'], ru: ['Сосиска', 'Багет', 'Батон', 'Огурец', 'Кабачок', 'Эклер']},
  tall: {en: ['Antenna', 'Asparagus', 'Pepper Mill', 'Lamp Post', 'Leek', 'Noodle'], ru: ['Антенна', 'Сельдерей', 'Фонарь', 'Лапша', 'Бамбук', 'Телеграф']},
  round: {en: ['Dumpling', 'Turnip', 'Potato', 'Meatball', 'Pumpkin', 'Bun'], ru: ['Пельмень', 'Редис', 'Картофан', 'Пончик', 'Тефтель', 'Колобок']},
  many: {en: ['Spaghetti', 'Umbrella', 'Chandelier', 'Trousers', 'Hairbrush'], ru: ['Макарон', 'Зонтик', 'Канделябр', 'Расчёска', 'Штаны']},
  any: {en: ['Waffle', 'Button', 'Biscuit', 'Pancake', 'Muffin', 'Teapot', 'Marmalade', 'Sock', 'Pudding', 'Crumb', 'Toast', 'Radish', 'Kettle', 'Mustard'], ru: ['Вафля', 'Сухарик', 'Блинчик', 'Чайник', 'Носок', 'Пирожок', 'Ватрушка', 'Бублик', 'Кисель', 'Тапок', 'Самовар', 'Изюм', 'Пряник', 'Валенок']}
}
/** A funny name that fits the body a little. facts: from shape(). pick: a number from 0 to 1. */
export function nameFor(lang, facts, pick = Math.random) {
  const l = /^ru/i.test(lang) ? 'ru' : 'en', of = a => a[Math.floor(pick() * a.length)], kind = facts.feet > 5 ? 'many' : facts.length > 2 * facts.height * .9 ? 'long' : facts.height > 1.35 * facts.length ? 'tall' : facts.feet < 3 || facts.body > .05 ? 'round' : 'any'
  return `${of(TITLES[l])} ${of(THINGS[pick() < .7 ? kind : 'any'][l])}`
}
