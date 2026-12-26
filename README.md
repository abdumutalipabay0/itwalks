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

With the cat came [its 3D page](https://abdumutalipabay0.github.io/itwalks/robots/cat/), a video, nine print files, a shopping list, a building guide and the program for the board, 18 minutes after the message: [the whole folder](gallery/cat/folder).

## What you get

- **A robot you can play with**: a 3D page in one file. Drive it, pull it, throw balls at it, right in the browser.
- **A walk that survives a bad day**: it is tested in 100 worlds with slippery floors, weak servos, loose gears and a sagging battery.
- **The program** for your Arduino, ESP32 or Raspberry Pi Pico, with a setup mode, steering, a push button or a page on your phone. It stands up slowly and switches the servos on one after the other.
- **Steering**: forward, back, turning, and sideways if the legs can do it. [Which legs can turn](validation/#which-legs-can-turn)
- **Print files, a shopping list and a building guide** from your agent, with `solid.py` for pockets and horn seats of 12 common servos.
- **A video** to send to somebody.

It runs on your laptop's processor: no GPU, no ROS, no account.

## Install

You need Claude Code or another agent that reads skills, Node 22.20 or newer for `npx`, and [uv](https://docs.astral.sh/uv/) or Python 3.11.

```bash
npx skills add abdumutalipabay0/itwalks
```

It asks where to install: into the folder you are in (Project) or for all your projects (Global). It also asks for your agent, unless it finds exactly one.

- **Claude Code** made the seven robots below with it.
- **[Codex](https://learn.chatgpt.com/docs/build-skills), [Gemini CLI](https://geminicli.com/docs/cli/skills/), [Cursor](https://cursor.com/docs/skills) and [GitHub Copilot](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills)**: the same command installs it there, into `.agents/skills`. In Codex, begin your message with `$itwalks`.

Or in Claude Code: `/plugin marketplace add abdumutalipabay0/itwalks`, then `/plugin install itwalks@itwalks`.

Then ask for a robot, in one message.

## What do you have?

| You have | Say to your agent | You get |
|---|---|---|
| servos and a 3D printer | "Make me a small fox that walks, with my eight MG90S and an Arduino Nano" | a body, a walk, print files, the program for the Nano |
| a [Petoi Bittle](examples/bittle), an [Otto](examples/otto), a [Sesame](examples/sesame) or the [spider with 12 SG90](examples/spider-regis) | "Find a walk for my spider, it weighs 700 g with the camera" | a walk for your weight. Its wires and horns stay as they are |
| another robot, built and wired | "These are its pins and pulses, write the program for my walk" | [a program for your wiring](skills/itwalks/references/sketch.md#a-robot-that-is-wired-already-wiring), in a second |
| a MuJoCo or URDF file | "Will this one walk with MG996R? It weighs 1.4 kg on my scale" | a walk and an exam, or a no with the nearest yes |
| a walk of your own | "Examine my controller" | the same exam: 100 worlds, in 10 to 40 seconds |
| a robot that sinks, shakes or resets | "My hexapod shakes when it stands" | what to check first, and with which tool |
| servos in a drawer | "What can an MG90S really lift?" | what it lifted in whose tests, from 0.5 to 1.7 kg cm, and a small program to test yours with a bottle of water |

## Seven robots, one message each

Each one came out of a single message to a fresh agent with the skill; the cat's agent was also told to draw the parts with `solid.py`. Click one to drive it.

| | asked for, in short | servos | parts | in simulation | minutes |
|---|---|---|---|---|---|
| [<img src="assets/cat.webp" width="140" alt="cat">](https://abdumutalipabay0.github.io/itwalks/robots/cat/) | A cat about the size of a hand, with eight MG90S from home | 8 MG90S | 47 euros plus servos | WALKS, 7 cm a second, turns slowly | 18 |
| [<img src="assets/crab.webp" width="140" alt="crab">](https://abdumutalipabay0.github.io/itwalks/robots/crab/) | A crab that scuttles sideways, 70 dollars | 12 SG90 | $70 | WALKS, 10 cm a second, cannot turn | 43 |
| [<img src="assets/dino.webp" width="140" alt="dino">](https://abdumutalipabay0.github.io/itwalks/robots/dino/) | A small dinosaur on two legs | 4 MG90S | $41 plus servos | WALKS, WITH PROBLEMS: 5 cm a second, flat floors only | 29 |
| [<img src="assets/turtle.webp" width="140" alt="turtle">](https://abdumutalipabay0.github.io/itwalks/robots/turtle/) | A slow classroom turtle on AA batteries, 60 dollars | 8 MG90S | $58 | WALKS, 3 cm a second | 32 |
| [<img src="assets/dog.webp" width="140" alt="dog">](https://abdumutalipabay0.github.io/itwalks/robots/dog/) | A dog with 12 servos and an ESP32, 100 dollars | 12 MG90S | $93 | WALKS, 11 cm a second | 64 |
| [<img src="assets/spider.webp" width="140" alt="spider">](https://abdumutalipabay0.github.io/itwalks/robots/spider/) | A creepy spider with eight legs, 120 dollars | 16 SG90 | $117 | WALKS, 6 cm a second | 38 |
| [<img src="assets/cola.webp" width="140" alt="cola">](https://abdumutalipabay0.github.io/itwalks/robots/cola/) | Six legs that bring a can of cola across the desk, 150 euros | 12 MG996R | 144 to 187 euros | WALKS, WITH PROBLEMS: 10 cm a second, but its battery, just charged, is a little too strong for the servos | 21 |

They are designs in simulation, ready for a prototype. Each page says what its servos have to lift and which battery it needs: test one servo before you buy the set, `servo MG90S --test-sketch` writes the program for that. All numbers of the seven are in [validation](validation/#seven-robots-by-fresh-agents).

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

Under each line stands the command that tries it.

## You already have a robot

MuJoCo files work, and so do most URDF files as people publish them. If you have [uv](https://docs.astral.sh/uv/) and git, one line tries it:

```bash
uvx --from git+https://github.com/abdumutalipabay0/itwalks itwalks walk crab          # then open crab-walk/robot.html
```

This crab comes with itwalks and has 18 MG996R. For your own robot, install the command:

```bash
pip install git+https://github.com/abdumutalipabay0/itwalks          # Python 3.11 or newer, in a virtual environment

itwalks walk my_robot.xml --servo MG90S --power "4 AA NiMH"
itwalks exam my_robot.xml my_controller.py --trust --servo MG90S --power "4 AA NiMH" -o my-exam     # with your own walk
```

`--trust`, because `exam` runs that Python file: read it first if it is not yours. No command writes over a file that itwalks did not write.

In a clone it is `uv run skills/itwalks/scripts/itwalks.py walk crab`.

Will your servos carry it? Ask the [calculator](https://abdumutalipabay0.github.io/itwalks/lab.html).

## Beside real robots

People have published the walks of three robots that stand in many homes. We gave the simulation the same walks and compared the speed:

| Robot | Simulation | Real robot |
|---|---|---|
| [Petoi Bittle](examples/bittle), its own trot | 17 cm/s | about 17 cm/s |
| [Spider with 12 SG90](examples/spider-regis), its published walk | 4.7 cm/s | 3.0 to 3.3 cm/s |
| [Otto](examples/otto), which shuffles without lifting its feet | 3.7 to 4.7 cm/s | 0.8 to 1.2 cm/s |

With legs that lift, the simulation is at most one and a half times too quick; feet that shuffle are much slower in real life. Plan with some reserve. For each of the three there is a new walk by itwalks, on the wires that you have.

And one for [Sesame](examples/sesame), the little robot with a face: in the simulation 12 cm a second, where the walk that it comes with makes 6.6.

**Be the first with a real one.** Do you own a Bittle, an Otto, a Sesame or this spider? Flash the walk, take a tape measure, and [tell us how far it got](https://github.com/abdumutalipabay0/itwalks/issues). The first builds get a place on this page.

## How it works

A walk is a few waves per joint, so it fits on an Arduino. itwalks tries 10,000 of them, 24,000 for two legs, in [MuJoCo](https://github.com/google-deepmind/mujoco), and keeps the best in worse and worse worlds. Then comes the exam, in 100 worlds that the search has never seen: walk, stand, stop, turn, cross bumps, get up, keep the servos cool. [All rules](validation/EXAM.md)

Its servos get weaker with speed and with the battery, as real ones do. The [table](skills/itwalks/references/servos.md) has 69 and says where each number comes from.

To read the code, start with the [list of its parts](skills/itwalks/scripts/itwalks_core/__init__.py). How we test, and everything that came out: [validation](validation/).

It is made for small robots with legs and hobby servos. For wheels, drones, arms or full-size humanoids take another tool.

## Listed in

The [survey of AI for 3D modeling and robotics](https://mit-cdfg.github.io/Survey-AI-for-3D-modeling-Robotics/#sub-robot-design-and-simulation) by MIT CSAIL's Computational Design and Fabrication Group (case R171), the [survey on brain-body co-design](https://github.com/Yuxing-Wang-THU/SurveyBrainBody), [Awesome Quadrupedal Robots](https://github.com/curieuxjy/Awesome_Quadrupedal_Robots), [Awesome MuJoCo](https://github.com/Tadinu/awesome_mujoco), [Awesome Embodied AI](https://github.com/wadeKeith/Awesome-Embodied-AI) and more.

MIT license. [Leung-Kam-Ho/ItWalks](https://github.com/Leung-Kam-Ho/ItWalks) is another, older project of the same name.
