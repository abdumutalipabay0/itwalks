<div align="center">

# itwalks

**Say what robot you want. Your coding agent draws it, itwalks teaches it to walk in simulation.**

[![test](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml/badge.svg)](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-e4572e)](LICENSE)
[![Agent skill](https://img.shields.io/badge/agent-skill-17191f)](skills/itwalks/SKILL.md)

[![Seven robots walking in simulation, each made from one message](assets/robots.webp)](https://abdumutalipabay0.github.io/itwalks/)

### [Push one around in your browser](https://abdumutalipabay0.github.io/itwalks/robots/dog/index.html#live)

MuJoCo runs in the page, nothing to install: drag the robot, throw balls at it, make the floor slippery. [All seven robots](https://abdumutalipabay0.github.io/itwalks/)

Case R171 in the [survey of frontier models for 3D modeling and robotics](https://mit-cdfg.github.io/Survey-AI-for-3D-modeling-Robotics/#sub-robot-design-and-simulation) by MIT CSAIL's Computational Design and Fabrication Group

</div>

> **Asked:** Can you make me a walking robot cat, about hand-sized? I have a 3D printer and eight MG90S.
>
> **Claude with itwalks, 18 minutes later:** Your cat walks in simulation: 0.69 m in ten seconds, and it kept walking in 100 of 100 worlds with weak servos and slippery floors. [...]
>
> It is 20 cm long and weighs 0.36 kg. It goes forward and back. **It did not learn to turn or to step sideways**: with two servos per leg you have to set it straight by hand. [...]
>
> Nobody has printed or built this cat yet. The size of the servo arms is an estimate: test the fit first. Worth a prototype, not a promise.

With it came [the 3D page](https://abdumutalipabay0.github.io/itwalks/robots/cat/), a video, nine print files, the program for the board and a building guide: [the whole folder](gallery/cat/folder). We wrote the question. Claude wrote the answer.

## Install

You need Claude Code or another agent that reads skills, Node for `npx`, and [uv](https://docs.astral.sh/uv/) or Python 3.11.

```bash
npx skills add abdumutalipabay0/itwalks
```

Or in Claude Code: `/plugin marketplace add abdumutalipabay0/itwalks`, then `/plugin install itwalks@itwalks`.

Then ask for a robot, in one message. itwalks runs on your laptop's processor: no GPU, no ROS, no account.

## Seven robots, one message each

We wrote the messages, and a fresh Claude with the skill got each one once. The cat came last, and its agent was also told to draw the parts with our `solid.py`. Prices are before shipping, some are guesses. To build one you also need a 3D printer and a soldering iron.

| | asked for, in short | servos | parts | in simulation | minutes |
|---|---|---|---|---|---|
| [<img src="assets/cat.webp" width="140" alt="cat">](https://abdumutalipabay0.github.io/itwalks/robots/cat/) | A cat about the size of a hand, with eight MG90S from home | 8 MG90S | 47 euros plus servos | WALKS, 7 cm a second, cannot turn | 18 |
| [<img src="assets/crab.webp" width="140" alt="crab">](https://abdumutalipabay0.github.io/itwalks/robots/crab/) | A crab that scuttles sideways, 70 dollars | 12 SG90 | $70 | WALKS, 10 cm a second, cannot turn | 43 |
| [<img src="assets/dino.webp" width="140" alt="dino">](https://abdumutalipabay0.github.io/itwalks/robots/dino/) | A small dinosaur on two legs | 4 MG90S | $41 plus servos | WALKS, WITH PROBLEMS: 5 cm a second, flat floors only | 29 |
| [<img src="assets/turtle.webp" width="140" alt="turtle">](https://abdumutalipabay0.github.io/itwalks/robots/turtle/) | A slow classroom turtle on AA batteries, 60 dollars | 8 MG90S | $58 | WALKS, 3 cm a second | 32 |
| [<img src="assets/dog.webp" width="140" alt="dog">](https://abdumutalipabay0.github.io/itwalks/robots/dog/) | A dog with 12 servos and an ESP32, 100 dollars | 12 MG90S | $93 | WALKS, 11 cm a second | 64 |
| [<img src="assets/spider.webp" width="140" alt="spider">](https://abdumutalipabay0.github.io/itwalks/robots/spider/) | A creepy spider with eight legs, 120 dollars | 16 SG90 | $117 | WALKS, 6 cm a second | 38 |
| [<img src="assets/cola.webp" width="140" alt="cola">](https://abdumutalipabay0.github.io/itwalks/robots/cola/) | Six legs that bring a can of cola across the desk, 150 euros | 12 MG996R | 144 to 187 euros | WALKS, 10 cm a second | 21 |

The dinosaur fails on small bumps. Over 6 mm, a cable or the edge of a rug, it walked in 34 of 40 worlds, and we ask for 36. The dog is a close call there: 37 in the exam, but too few in 5 of 10 repeats with other worlds.
On flat floors the dog walked in 99 of the 100 worlds, the others in all.

The bigger risk is weak copies of the servos. With those the dog walked in 22 of 40 worlds, the cat and the crab in 24, the dinosaur in 35, the others in all 40.

One search for a walk took 35 seconds to 14 minutes. Every agent ran more than one, the dog's agent 18.

## What you get

- **A 3D page**: one file, works offline. Online you can drive the robot in it.
- **A video** to send to somebody.
- **The program** for an Arduino, ESP32 or Raspberry Pi Pico. So far it was only compiled on a computer and run against simulated servos, never on a board.
- **Print files, a shopping list and the first three steps**, made by your agent. The skill tells it how.
- `solid.py` helps your agent draw the printed parts: pockets, screw holes and horn seats for 12 common servos. Nobody has printed any of them yet.
- With `walk --phone`, an ESP32 opens its own WiFi and you steer from your phone. Not tried on a real board yet.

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

MuJoCo and URDF files work:

```bash
git clone https://github.com/abdumutalipabay0/itwalks && cd itwalks
pip install mujoco numpy pillow          # Python 3.11 or newer, in a virtual environment
alias itwalks="python '$PWD/skills/itwalks/scripts/itwalks.py'"

itwalks walk crab                        # then open crab-walk/robot.html
itwalks walk my_robot.xml --servo MG90S --power "4 AA NiMH"
itwalks exam my_robot.xml my_controller.py --servo MG90S --power "4 AA NiMH" -o my-exam     # with your own walk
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
