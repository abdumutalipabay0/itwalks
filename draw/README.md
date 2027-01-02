# Draw a creature. It learns to walk.

The page at https://abdumutalipabay0.github.io/itwalks/draw/. You draw an animal from the side. The drawing becomes round, falls over a lot, and learns to walk while you watch. Then you can steer it, throw balls at it, knock over pins, save a video, and send a link to a friend who can race against it.

## How it learns

1. The drawing becomes a robot model: a body, and two joints at the hip and one at the knee of every leg, each with a motor. `read.js` finds out which line is what, `shape.js` builds the robot.
2. The walk is a rhythm: a few numbers for every joint that say when it moves and how far, and a few more that say how it reacts when the body leans.
3. The computer tries thousands of these rhythms in a physics simulation. It starts with weak versions of a few common ones, so the first tries fall over. It keeps the ones that get far without falling, changes them a little and tries again. The method is called CMA-ES.
4. When it walks, it also practises curves, and somebody pushes it.
5. The creature cannot see. It only feels how its body leans and which way it is turned. The eyes are for show.

What you see during the learning are real tries of this search, good ones and bad ones.

## What it cannot do

- Without legs there is no walk. If you draw a house, the marker adds two legs.
- Creatures on two legs learn more slowly, fall more often, and many of them cannot walk curves.
- Very short legs and very thin, tall bodies sometimes do not learn it. Then the page says what to change.
- The ground is flat. The pins fall over by a simple rule and not by the physics of the creature.
- It needs WebGL2, and a slow computer needs more time.

## Where to begin reading

`main.js` holds the way through the page together and says at the top which file does what. `learn.js` is the search, `sculpt.js` makes the clay, `clay.js` is the renderer, and `link.js` puts a creature into an address and checks what strangers wrote there.

There is no framework and no build step. Open `web/draw/index.html` with any small web server. The tests are in `web/test/draw.test.mjs`:

    node --test web/test/draw.test.mjs

## What leaves your browser

Nothing that you draw. The page loads its own files, and the physics engine from cdn.jsdelivr.net, which it compares with a fixed checksum before it runs it. A link has the drawing and the walk behind the `#`, and browsers do not send that part to a server. If the graphics card takes the picture away, the page keeps the drawing in the memory of this one tab until it has loaded again.

## Thanks

The physics is [MuJoCo](https://github.com/google-deepmind/mujoco) (Apache 2.0). The font is Onest (`font/OFL.txt`). The code of this page is MIT, like the rest of itwalks.

Other pages have the same idea, each in its own way. Two that are worth a visit: [Up You Get](https://avihet1405.github.io/up-you-get/) and [Emekle](https://emekle.feritfurkanayyildiz.workers.dev/).
