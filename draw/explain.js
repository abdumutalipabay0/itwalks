/* One plain sentence for everything that does not work, in the words of a friend and not of a program: what is the
   matter with this drawing, and what to change. Every sentence rests on something
   measured.  (MIT)

   explain(creature, outcome, lang)   after the learning -> {why, text} or null if all is well. creature: from shape(),
   outcome: from learn()
   say(why, lang)                     the sentence for a reason, also those of shape(): {ok: false, why} */
const WORDS = {

  // ---- from shape(): it is not a creature yet
  empty: [
    'Draw a body first: one line around, like a potato.', 'Сначала нарисуй тело: одну линию по кругу, как картошку.'
  ],
  dot: [
    'That is only a dot. Draw a body: one line around, like a potato.',
    'Это только точка. Нарисуй тело: одну линию по кругу, как картошку.'
  ],
  body: [
    'There is no body yet. Draw one line around that ends where it began.',
    'Тела пока нет. Обведи его одной линией, чтобы конец сошёлся с началом.'
  ],
  legs: [
    'It needs legs. Draw a line from the body down to the ground.',
    'Ему нужны ноги. Проведи линию от тела вниз до земли.'
  ],
  short: [
    'Its legs end above its belly, so they cannot reach the ground. Make them longer.',
    'Ноги кончаются выше живота и не достают до земли. Сделай их длиннее.'
  ],
  muddle: [
    'These lines are hard to understand. Try again with a round body and a few legs.',
    'В этих линиях трудно разобраться. Попробуй ещё раз: круглое тело и несколько ног.'
  ],
  // ---- from learn(): it tried, and it did not get far
  feet: [
    'None of its legs reaches the ground. Draw them longer.', 'Ни одна нога не достаёт до земли. Нарисуй их длиннее.'
  ],
  low: [
    'Its legs are very short, so its belly rubs on the ground. Try longer ones.',
    'У него очень короткие ноги, и живот трётся о землю. Попробуй длиннее.'
  ],
  two: [
    'Two legs are the hardest of all. Give it one more, or make the body smaller.',
    'На двух ногах ходить труднее всего. Добавь ему ещё одну ногу или сделай тело поменьше.'
  ],
  top: [
    'It is very tall on a small stand, so it tips over. Draw its legs further apart.',
    'Он высокий, а стоит узко, поэтому падает. Расставь ноги пошире.'
  ],
  ahead: [
    'Most of its weight hangs in front of its legs, so it falls on its nose. Move a leg further forward.',
    'Почти весь вес впереди ног, и он падает носом вниз. Поставь одну ногу поближе к голове.'
  ],
  behind: [
    'Most of its weight hangs behind its legs, so it sits down. Move a leg further back.',
    'Почти весь вес позади ног, и он садится. Поставь одну ногу поближе к хвосту.'
  ],
  heavy: [
    'That is a big body for such thin legs. Draw it smaller, or give it more legs.',
    'Тело слишком большое для таких тонких ног. Нарисуй его поменьше или добавь ног.'
  ],
  falls: [
    'It walks, but it still trips. Let it practise a little longer.',
    'Он уже ходит, но ещё спотыкается. Пусть потренируется подольше.'
  ],
  slow: [
    'It walks, but slowly. Longer legs would take longer steps.',
    'Он идёт, но медленно. С длинными ногами шаги будут больше.'
  ],
  broke: [
    'Something went wrong while it was learning. Let it try once more.',
    'Во время учёбы что-то сломалось. Пусть попробует ещё раз.'
  ],
  stuck: [
    'It has not learned to walk yet. Let it try again, or change its legs a little.',
    'Он пока не научился ходить. Дай ему попробовать ещё раз или немного измени ноги.'
  ]
}
export const REASONS = Object.keys(WORDS)
export const say = (why, lang = 'en') => (WORDS[why] || WORDS.stuck)[/^ru/i.test(lang) ? 1 : 0]

export function explain({facts: f}, o, lang = 'en') {
  const why = reason(f, o)
  return why && {why, text: say(why, lang)}
}
/** All lengths in f are shares of the whole drawing, or of its height: see facts in shape.js. */
function reason(f, o) {
  if (o.why) return o.why
  const pace = Math.sqrt(9.81 * f.height * f.meters)
  const slow = o.speed < .07 * pace
  const trips = o.steady < .6
  if (o.ok && !slow && !trips) return null
  // the plainest fault of the drawing comes first
  if (f.room < .09 || o.drag > .25) return 'low'
  if (!o.ok) {
    if (f.two) return 'two'
    if (f.off < -.04) return 'ahead'
    if (f.off > .04) return 'behind'
    if (f.base < .45 * f.weight) return 'top'
    if (f.body > .05 * f.legs && f.thin < .035) return 'heavy'
  }
  if (!o.ok) return 'stuck'
  return trips ? 'falls' : 'slow'
}
