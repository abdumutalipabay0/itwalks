<div align="center">

# itwalks

**Say what robot you want. Your coding agent draws it, itwalks teaches it to walk in simulation.**

[![test](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml/badge.svg)](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-e4572e)](LICENSE)
[![Agent skill](https://img.shields.io/badge/agent-skill-17191f)](skills/itwalks/SKILL.md)

[![A robot cat walks in the simulation while somebody throws balls at it. The sixth weighs 120 g and knocks it over](assets/play.webp)](https://abdumutalipabay0.github.io/itwalks/robots/cat/index.html#live)

This cat came out of one message: *"Can you make me a walking robot cat, about hand-sized? I have a 3D printer and eight MG90S."*

### [Throw a ball at it yourself](https://abdumutalipabay0.github.io/itwalks/robots/cat/index.html#live)

MuJoCo runs in the page, nothing to install: drag the robot, load its back, make the floor slippery. [All seven robots](https://abdumutalipabay0.github.io/itwalks/)

Case R171 in the [survey of frontier models for 3D modeling and robotics](https://mit-cdfg.github.io/Survey-AI-for-3D-modeling-Robotics/#sub-robot-design-and-simulation) by MIT CSAIL's Computational Design and Fabrication Group

</div>

> **Claude with itwalks, 18 minutes later:** Your cat walks in simulation: 0.69 m in ten seconds, and it kept walking in 100 of 100 worlds with weak servos and slippery floors. [...]
>
> It is 20 cm long and weighs 0.36 kg. It goes forward and back. **It did not learn to turn or to step sideways**: with two servos per leg you have to set it straight by hand. [...]
>
> Nobody has printed or built this cat yet. The size of the servo arms is an estimate: test the fit first. Worth a prototype, not a promise.

With it came [the 3D page](https://abdumutalipabay0.github.io/itwalks/robots/cat/), a video, nine print files, the program for the board and a building guide: [the whole folder](gallery/cat/folder). The question is ours, the answer is as it came. Since version 0.3 the same cat also learned to turn, slowly and on the spot: 10 degrees a second.

## Install

You need Claude Code or another agent that reads skills, Node 22.20 or newer for `npx`, and [uv](https://docs.astral.sh/uv/) or Python 3.11.

```bash
npx skills add abdumutalipabay0/itwalks
```

It asks where to install: into the folder you are in (Project) or for all your projects (Global). It also asks for your agent, unless it finds exactly one.

- **Claude Code** made the seven robots below with it.
- **[Codex](https://learn.chatgpt.com/docs/build-skills), [Gemini CLI](https://geminicli.com/docs/cli/skills/), [Cursor](https://cursor.com/docs/skills) and [GitHub Copilot](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills)**: we only checked the installing. The skill lands in `.agents/skills`, and their documentation says they look there. We have not made a robot with them yet. In Codex, write `$itwalks` in front of your message: since version 0.176 its command line shows the model only the names of skills, not what they are for.

Or in Claude Code: `/plugin marketplace add abdumutalipabay0/itwalks`, then `/plugin install itwalks@itwalks`.

Then ask for a robot, in one message. itwalks runs on your laptop's processor: no GPU, no ROS, no account.

## What do you have?

| You have | Say to your agent | You get |
|---|---|---|
| servos and a 3D printer | "Make me a small fox that walks, with my eight MG90S and an Arduino Nano" | a body, a walk, print files, the program for the Nano |
| a [Petoi Bittle](examples/bittle), an [Otto](examples/otto) or the [spider with 12 SG90](examples/spider-regis) | "Find a walk for my spider, it weighs 700 g with the camera" | a walk for your weight. Its wires and horns stay as they are |
| another robot, built and wired | "These are its pins and pulses, write the program for my walk" | [a program for your wiring](skills/itwalks/references/sketch.md#a-robot-that-is-wired-already-wiring), in a second |
| a MuJoCo or URDF file | "Will this one walk with MG996R? It weighs 1.4 kg on my scale" | a walk and an exam, or a no with the nearest yes |
| a walk of your own | "Examine my controller" | the same exam: 100 worlds, in 10 to 40 seconds |
| a robot that sinks, shakes or resets | "My hexapod shakes when it stands" | what to check first, and with which tool |
| servos in a drawer | "What can an MG90S really lift?" | what it lifted in whose tests, from 0.5 to 1.7 kg cm, and a small program to test yours with a bottle of water |

## Seven robots, one message each

We wrote the messages, and a fresh Claude with the skill got each one once. The cat came last, and its agent was also told to draw the parts with our `solid.py`. Prices are before shipping, some are guesses. To build one you also need a 3D printer and a soldering iron.

| | asked for, in short | servos | parts | in simulation | minutes |
|---|---|---|---|---|---|
| [<img src="assets/cat.webp" width="140" alt="cat">](https://abdumutalipabay0.github.io/itwalks/robots/cat/) | A cat about the size of a hand, with eight MG90S from home | 8 MG90S | 47 euros plus servos | WALKS, 7 cm a second, turns slowly | 18 |
| [<img src="assets/crab.webp" width="140" alt="crab">](https://abdumutalipabay0.github.io/itwalks/robots/crab/) | A crab that scuttles sideways, 70 dollars | 12 SG90 | $70 | WALKS, 10 cm a second, cannot turn | 43 |
| [<img src="assets/dino.webp" width="140" alt="dino">](https://abdumutalipabay0.github.io/itwalks/robots/dino/) | A small dinosaur on two legs | 4 MG90S | $41 plus servos | WALKS, WITH PROBLEMS: 5 cm a second, flat floors only | 29 |
| [<img src="assets/turtle.webp" width="140" alt="turtle">](https://abdumutalipabay0.github.io/itwalks/robots/turtle/) | A slow classroom turtle on AA batteries, 60 dollars | 8 MG90S | $58 | WALKS, 3 cm a second | 32 |
| [<img src="assets/dog.webp" width="140" alt="dog">](https://abdumutalipabay0.github.io/itwalks/robots/dog/) | A dog with 12 servos and an ESP32, 100 dollars | 12 MG90S | $93 | WALKS, 11 cm a second | 64 |
| [<img src="assets/spider.webp" width="140" alt="spider">](https://abdumutalipabay0.github.io/itwalks/robots/spider/) | A creepy spider with eight legs, 120 dollars | 16 SG90 | $117 | WALKS, 6 cm a second | 38 |
| [<img src="assets/cola.webp" width="140" alt="cola">](https://abdumutalipabay0.github.io/itwalks/robots/cola/) | Six legs that bring a can of cola across the desk, 150 euros | 12 MG996R | 144 to 187 euros | WALKS, WITH PROBLEMS: 10 cm a second, but its battery, just charged, is a little too strong for the servos | 21 |

The dinosaur fails on small bumps. Over 6 mm, a cable or the edge of a rug, it walked in 34 of 40 worlds, and we ask for 36. The dog is a close call there: 37 in the exam, but too few in 5 of 10 repeats with other worlds.
On flat floors the dog walked in 99 of the 100 worlds, the others in all.

The dog, the crab and the turtle need good, full AA cells. The dog also needs MG90S that really lift 300 g at 4 cm, and in tests this servo lifted 135 to 425 g. The page of each robot says what its servos must lift: test one before you buy the set.

The bigger risk is weak copies of the servos. With those the dog walked in 22 of 40 worlds, the crab in 24, the cat in 30, the dinosaur in 35, the others in all 40.

One search for a walk took 35 seconds to 14 minutes. Every agent ran more than one, the dog's agent 18.

## What you get

- **A 3D page**: one file, works offline. Online you can drive the robot in it.
- **A walk that you can steer**: forward, back, turning, and sideways if the legs can do it. Dogs and cats with two servos per leg turn slowly and only on the spot: 21 of 24 of our test walks learned it, before version 0.3 it was 5. [Which legs can turn](validation/#which-legs-can-turn)
- **A video** to send to somebody.
- **The program** for an Arduino, ESP32 or Raspberry Pi Pico. It switches the servos on one after the other and stands up slowly, because all at once is where cheap supplies break down. So far it was only compiled on a computer and run against simulated servos, never on a board.
- **Print files, a shopping list and the first three steps**, made by your agent. The skill tells it how.
- `solid.py` helps your agent draw the printed parts: pockets, screw holes and horn seats for 12 common servos. Nobody has printed any of them yet.
- **Your files stay yours.** No command writes over a file that itwalks did not write.
- With `walk --phone`, an ESP32 opens its own WiFi and you steer from your phone. Not tried on a real board yet.

## How far can you trust it?

Three robots exist in many homes, and people have published their walks. So we drew these robots, gave the simulation the walks that they already have, and compared with what the real ones do.

| Robot | What we compared | Simulation | Real robot |
|---|---|---|---|
| Petoi Bittle | speed of its own trot | 17 cm/s | about 17 cm/s, one owner, one rough run |
| | does that trot stay up? | falls in 37 of 100 worlds | its owner mentions no fall |
| Spider, 12 SG90 | speed of its published walk | 4.7 cm/s | 3.0 to 3.3 cm/s, read from one video |
| Otto | speed of the walk in its library | 3.7 or 4.7 cm/s | **0.8 to 1.2 cm/s**, read from one video |

The speed fitted once, was one and a half times too high once, and three to six times too high once, for a robot that shuffles without lifting its feet. **Count on less than the page says.** We changed nothing to come closer. [Bittle](examples/bittle), [spider](examples/spider-regis), [Otto](examples/otto): each has a walk by itwalks that nobody has tried on the real robot yet.

Do you own one? Ten seconds and a tape measure, and you are the first person who knows. [Tell us](https://github.com/abdumutalipabay0/itwalks/issues), also if it fell.

## A no comes with the nearest yes

The cat above with 700 g instead of 360, on the same servos and four AA cells:

```
$ itwalks check gallery/cat/robot.xml --servo MG90S --weigh 700 --power "4 AA NiMH"
 - As it is, `walk` would not even search: It stands only because its feet push sideways against the floor [...]
The nearest that holds, one change at a time. This is only the sum of standing: `walk` has to confirm it.
 - 290 g in all instead of 700 g. That leaves 206 g in the trunk, for frame, battery and boards (your battery weighs about 120 g).
 - MG92B instead of MG90S (about the same size and weight; its strength is listed only, nobody's test found). It asks for more amps, so it needs another supply too: [...]
 - MG995 instead of MG90S (larger: 55 g each, 41 x 20 x 43 mm; its strength is measured). [...]
```

Under each line stands the command that tries it. We checked this on eight robots that were too heavy: 14 of 14 such changes then walked in the simulation. Of 10 more that it marks as "at the edge", 3 walked, 6 walked with problems and 1 did not. [How we checked](validation/)

## What the exam does

Every robot has to walk in the same 100 worlds, and the search does not practise in them. Each one is wrong in its own way: a slippery floor, parts heavier than planned, weak and late servos, loose gears, a nudge, a
sagging battery. Then it has to stand, stop, cross small bumps and keep its servos cool. With four legs or more it also has to get up, and if it can turn, it must not fall while it does. [All rules](validation/EXAM.md).

## Why not just ask Claude?

You can, and often that is enough. We tested it, before 0.2:

| | with itwalks | Claude alone |
|---|---|---|
| 24 robots designed: passed our simulation | 23 | 21 |
| minutes for one of them, on average | 35 | 28 |
| 12 questions from robot forums: points of 120 | 104 to 109 | 115 to 117 |

The first row shows no difference (p = 0.63), and itwalks saved no time. In the last row Claude alone was better, so do not install this for advice.

Install it for the walk: the search for a gait, the exam, the 3D page and the program for the board are ready. The first 16 agents all wrote a search of their own, with the skill or without, and spent 5 to 40 minutes on it.
Then we gave the other 32 robots of that test to `walk`, one try each, with rules fixed beforehand. 30 of 32 passed the same judge, and with the agents' own walks it was also 30 of 32. So one command does what they programmed: it took 2 to 16 minutes, half of them under three. [All results, bad ones too](validation/).

## You already have a robot

MuJoCo files work, and most URDF files do: of 22 that people published, 17 can be used. If you have [uv](https://docs.astral.sh/uv/) and git, one line tries it:

```bash
uvx --from git+https://github.com/abdumutalipabay0/itwalks itwalks walk crab          # then open crab-walk/robot.html
```

This crab comes with itwalks and has 18 MG996R. It is not the one in the picture. It took two minutes on our laptop. For your own robot, install the command:

```bash
pip install git+https://github.com/abdumutalipabay0/itwalks          # Python 3.11 or newer, in a virtual environment

itwalks walk my_robot.xml --servo MG90S --power "4 AA NiMH"
itwalks exam my_robot.xml my_controller.py --trust --servo MG90S --power "4 AA NiMH" -o my-exam     # with your own walk
```

`--trust`, because `exam` runs that Python file. Read it first if it is not yours. The packages are pinned to exact versions and checksums.

In a clone it is `uv run skills/itwalks/scripts/itwalks.py walk crab`.

Will your servos carry it? Ask the [calculator](https://abdumutalipabay0.github.io/itwalks/lab.html).

## What it is not

It is a simulation, and **nobody has built one of the seven robots yet**. Plastic does not bend in it and cables do not pull. "WALKS" means worth a prototype, not more.

Not for wheels, drones, arms or full-size humanoids.

## How it works

A walk is a few waves per joint, so it fits on an Arduino. itwalks tries 10,000 of them, 24,000 for two legs, in [MuJoCo](https://github.com/google-deepmind/mujoco), and keeps the best in worse and worse worlds.
Its servos get weaker with speed, as real ones do. The [table](skills/itwalks/references/servos.md) has 69 and says where each number comes from. For 21 of them somebody has published a test.

To read the code, start with the [list of its parts](skills/itwalks/scripts/itwalks_core/__init__.py). Each part says at its top what it does and what it does not do.

## Build the first one

If you do, please [open an issue](https://github.com/abdumutalipabay0/itwalks/issues), whether it walked or fell. Nothing would help us more.

MIT license. [Leung-Kam-Ho/ItWalks](https://github.com/Leung-Kam-Ho/ItWalks) is another, older project of the same name.
