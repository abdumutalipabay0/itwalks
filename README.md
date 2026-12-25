<div align="center">

# itwalks

**Say what robot you want. Your coding agent draws it, itwalks teaches it to walk.**

[![test](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml/badge.svg)](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-e4572e)](LICENSE)
[![Agent skill](https://img.shields.io/badge/agent-skill-17191f)](skills/itwalks/SKILL.md)

[![Six robots walking in simulation, each made from one sentence](assets/six.webp)](https://abdumutalipabay0.github.io/itwalks/)

### [Turn them around in 3D](https://abdumutalipabay0.github.io/itwalks/)

</div>

> **Asked:** My son turns 8 and loves dinosaurs. Can we build a small one that walks on two legs? I have an Arduino Nano and some MG90S servos at home.
>
> **Claude with itwalks, 29 minutes later:** Yes. A 13 cm dinosaur on two legs, with your Nano and four MG90S. Touch his left side and he walks for 8 seconds. [...]
>
> **What the simulation says: WALKS.** 5 cm per second, and he stayed up in 100 of 100 worlds with weak servos, loose gears and slippery floors. He turns slowly.
>
> **Not known yet:** nobody has built or printed him, and the program has not run on a real Nano. [...]

With it came [the 3D page](https://abdumutalipabay0.github.io/itwalks/robots/dino/), a video, ten print files, the program for the Nano and a building guide. We wrote the question. Claude wrote the answer.

## Install

```bash
npx skills add abdumutalipabay0/itwalks
```

Or in Claude Code: `/plugin marketplace add abdumutalipabay0/itwalks`, then `/plugin install itwalks@itwalks`.

Then ask for a robot, in one sentence. itwalks runs on your laptop's processor: no GPU, no ROS, no account.

## Six robots, one sentence each

A fresh Claude with the skill got each sentence once and could not ask back. Prices come from the web, some are guesses.

| | asked for | servos | parts | in simulation | minutes |
|---|---|---|---|---|---|
| [<img src="assets/crab.webp" width="140" alt="crab">](https://abdumutalipabay0.github.io/itwalks/robots/crab/) | A crab that scuttles sideways, 70 dollars | 12 SG90 | $70 | WALKS, 10 cm a second, cannot turn | 43 |
| [<img src="assets/dino.webp" width="140" alt="dino">](https://abdumutalipabay0.github.io/itwalks/robots/dino/) | A small dinosaur on two legs | 4 MG90S | $41 | WALKS, 5 cm a second | 29 |
| [<img src="assets/cola.webp" width="140" alt="cola">](https://abdumutalipabay0.github.io/itwalks/robots/cola/) | Six legs that bring a can of cola across the desk, 150 euros | 12 MG996R | 144 to 187 euros | WALKS, 10 cm a second | 21 |
| [<img src="assets/turtle.webp" width="140" alt="turtle">](https://abdumutalipabay0.github.io/itwalks/robots/turtle/) | A slow classroom turtle on AA batteries, 60 dollars | 8 MG90S | $58 | WALKS, 3 cm a second | 32 |
| [<img src="assets/spider.webp" width="140" alt="spider">](https://abdumutalipabay0.github.io/itwalks/robots/spider/) | A creepy spider with eight legs, 120 dollars | 16 SG90 | $117 | WALKS, 6 cm a second | 38 |
| [<img src="assets/dog.webp" width="140" alt="dog">](https://abdumutalipabay0.github.io/itwalks/robots/dog/) | A dog with 12 servos and an ESP32, 100 dollars | 12 MG90S | $93 | WALKS, 11 cm a second | 64 |

The dog is a close call: it walked in 93 of 100 test worlds, and with weak copies of its servos in 14 of 40. The others walked in all 100. One search for a walk takes 1 to 15 minutes, and most agents ran several.

## What you get

- **A 3D page**: one file, works offline. Online you can drive the robot in it.
- **A video** to send to somebody.
- **The program** for an Arduino, ESP32 or Raspberry Pi Pico. So far it has only run on simulated boards.
- **Print files, a shopping list and the first three steps**, made by your agent. The skill tells it how.
- `solid.py` helps your agent draw printed parts with pockets, screw holes and horn seats that fit your servo. <!-- CHECK-SOLID: only if v0.2-f-solid is merged -->
- With `walk --phone`, an ESP32 opens its own WiFi and you steer from your phone. Not tried on a real board yet. <!-- CHECK-PHONE: only if v0.2-f-phone is merged -->

## What the exam does

Every robot has to walk in 100 worlds that the search never saw. Each one is wrong in its own way: a slippery floor, parts heavier than planned, weak and late servos, loose gears, a nudge, a
sagging battery. Then it has to stand, get up, stop, turn, cross small bumps and keep its servos cool. [All rules](validation/EXAM.md).

## Why not just ask Claude?

You can, and often that is enough. We tested it, before 0.2:

| | with itwalks | Claude alone |
|---|---|---|
| 24 robots designed: passed our simulation | 23 | 21 |
| 12 questions from robot forums: points of 120 | 104 to 109 | 115 to 117 |

The first row shows no difference (p = 0.63). In the second Claude alone was better, so do not install this for advice.

Install it for the walk. The first 16 agents all wrote their own search for a gait, with the skill or without, and spent 5 to 40 minutes on it. Now one command does that. We tried it on 13 of their
robots: all 13 passed, against 11 with the agents' own walks. That was a first look, not a planned test. [All results, bad ones too](validation/).
<!-- GAP-LOOK-2: the fixed repeat on 32 further bodies is not done (notes-0.2/design-test/OUR-WALKS.md, Look 2). When it is: put its two counts here, in the words its plan allows. The text is true without it. -->

## You already have a robot

MuJoCo and URDF files work:

```bash
git clone https://github.com/abdumutalipabay0/itwalks && cd itwalks
pip install mujoco numpy pillow          # Python 3.11 or newer, in a virtual environment
alias itwalks="python '$PWD/skills/itwalks/scripts/itwalks.py'"

itwalks walk crab
itwalks walk my_robot.xml --servo MG90S --power "4 AA NiMH"
itwalks exam my_robot.xml my_controller.py --servo MG90S --power "4 AA NiMH"     # with your own walk
```

With [uv](https://docs.astral.sh/uv/) you can skip `pip`: `uv run skills/itwalks/scripts/itwalks.py walk crab`.

Will your servos carry it? Ask the [calculator](https://abdumutalipabay0.github.io/itwalks/lab.html).

## What it is not

It is a simulation, and **nobody has built one of these robots yet**. Plastic does not bend in it and cables do not pull. "WALKS" means worth a prototype, not more.

Not for wheels, drones, arms or full-size humanoids.

## How it works

A walk is a few waves per joint, so it fits on an Arduino. itwalks tries 10,000 of them, 24,000 for two legs, in [MuJoCo](https://github.com/google-deepmind/mujoco), and keeps the best in worse and worse worlds.
Its servos get weaker with speed, as real ones do. The [table](skills/itwalks/references/servos.md) has 69 and says where each number comes from.

## Build the first one

If you do, please [open an issue](https://github.com/abdumutalipabay0/itwalks/issues), whether it walked or fell. Nothing would help us more.

MIT license. [Leung-Kam-Ho/ItWalks](https://github.com/Leung-Kam-Ho/ItWalks) is another, older project of the same name.
