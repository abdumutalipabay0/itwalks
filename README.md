<div align="center">

# itwalks

**Describe a robot. A minute later, it walks.**

[![test](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml/badge.svg)](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-e4572e)](LICENSE)
[![Agent skill](https://img.shields.io/badge/agent-skill-17191f)](skills/itwalks/SKILL.md)

[![Six robots racing: a lizard, a hexapod, a dog, a crab, a spider and a biped](assets/race.webp)](https://abdumutalipabay0.github.io/itwalks/)

### [▶ Play with it in your browser](https://abdumutalipabay0.github.io/itwalks/)

</div>

Tell your coding agent: *"make me a six-legged crab with cheap servos that walks sideways."* It draws the body, and
itwalks teaches it to walk in a physics simulator, on your laptop's CPU. So you know, **before** you print parts and buy motors:

- **Does it walk?** Also on a slippery floor, with a heavier battery, tired motors and loose gears?
- **Which servos do I need?** It tries eight common ones and names the smallest that does the job.
- **Will they burn out?** Many simulated gaits only work by running every motor near its limit. itwalks marks those down and warns you.

You get a 3D page to send to friends, a video, a report, and an **Arduino sketch** for the servos you picked: plain PWM, Feetech bus or DYNAMIXEL.

| [crab](https://abdumutalipabay0.github.io/itwalks/robots/crab.html) | [spider](https://abdumutalipabay0.github.io/itwalks/robots/spider.html) | [hexapod](https://abdumutalipabay0.github.io/itwalks/robots/hexapod.html) |
|:---:|:---:|:---:|
| [![crab](assets/crab.webp)](https://abdumutalipabay0.github.io/itwalks/robots/crab.html) | [![spider](assets/spider.webp)](https://abdumutalipabay0.github.io/itwalks/robots/spider.html) | [![hexapod](assets/hexapod.webp)](https://abdumutalipabay0.github.io/itwalks/robots/hexapod.html) |
| [**lizard**](https://abdumutalipabay0.github.io/itwalks/robots/lizard.html) | [**dog**](https://abdumutalipabay0.github.io/itwalks/robots/dog.html) | [**biped**](https://abdumutalipabay0.github.io/itwalks/robots/biped.html) |
| [![lizard](assets/lizard.webp)](https://abdumutalipabay0.github.io/itwalks/robots/lizard.html) | [![dog](assets/dog.webp)](https://abdumutalipabay0.github.io/itwalks/robots/dog.html) | [![biped](assets/biped.webp)](https://abdumutalipabay0.github.io/itwalks/robots/biped.html) |

Click one to turn it around in 3D. Each is [one short JSON file](skills/itwalks/robots/).

## Install

```bash
npx skills add abdumutalipabay0/itwalks
```

Or in Claude Code: `/plugin marketplace add abdumutalipabay0/itwalks`, then `/plugin install itwalks@itwalks`.

Then just ask: *"Design a robot spider on MG90S servos and make it walk."*

Without an agent:

```bash
git clone https://github.com/abdumutalipabay0/itwalks && cd itwalks
uv run skills/itwalks/scripts/itwalks.py walk crab
```

[uv](https://docs.astral.sh/uv/getting-started/installation/) fetches the right Python and packages by itself. With your own Python (3.11 or newer; the one that comes with macOS is 3.9,
too old): `pip install mujoco numpy pillow` in a virtual environment, then `python skills/itwalks/scripts/itwalks.py walk crab`.
No GPU, no ROS, no account. Below, `itwalks` is short for that script.

## Which motor should I buy?

```
$ itwalks motors dog

servo         volts   weight     speed  hottest   worlds  verdict
SG90           4.8V   0.83kg   0.00m/s     32%     0/100  DOES NOT WALK
MG90S          4.8V   0.89kg   0.00m/s     22%    15/100  DOES NOT WALK
XL330-M288       5V   0.94kg   0.11m/s     34%   100/100  WALKS
MG996R         4.8V   1.39kg   0.25m/s     23%   100/100  WALKS
XL430-W250      12V   1.41kg   0.35m/s     24%   100/100  WALKS
STS3215        7.4V   1.39kg   0.44m/s     29%    99/100  WALKS
DS3218         6.8V   1.45kg   0.45m/s     25%    95/100  WALKS
STS3215-12V     12V   1.39kg   0.43m/s     22%   100/100  WALKS

Smallest servo that does the job: XL330-M288
It is a serial-bus servo (Dynamixel) and needs its own adapter board. Smallest ordinary PWM servo that does the job: MG996R
```

Two and a half minutes. Every servo brings its own weight, torque and speed, and every robot learns its own gait for it.

## Already have a robot?

```bash
itwalks walk my_robot.urdf --servo STS3215
itwalks walk unitree_go2/go2.xml
```

[![The Unitree Go2 walking in the 3D page](assets/go2.webp)](https://abdumutalipabay0.github.io/itwalks/robots/go2.html)

URDF and MuJoCo files work as they are. Unitree's Go2 and ANYbotics' ANYmal C, from
[MuJoCo Menagerie](https://github.com/google-deepmind/mujoco_menagerie), both learn in under a minute.

## How sure is it?

Every robot below learned from scratch three times, and every run is listed in [validation](validation/). *Changed worlds* means 100
worlds the search never saw: friction from 0.5 to 1.2, part weights ±20%, motors at 70-100% strength, up to 40 ms of delay, sensor noise, and in half of
them 2° of free play in every servo (0.5° for robots that come with their own motors).

| robot | speed, three runs | changed worlds passed | hottest servo, worst run |
|---|---|---|---|
| lizard, 11 small servos | 0.62 / 0.58 / 0.56 m/s | 100 / 100 / 100 | 34% |
| hexapod, 18 servos | 0.52 / 0.54 / 0.42 m/s | 100 / 100 / 100 | 30% |
| dog, 12 servos | 0.25 / 0.27 / 0.28 m/s | 100 / 100 / 100 | 29% |
| crab, walks sideways, 18 servos | 0.23 / 0.26 / 0.31 m/s | 100 / 100 / 100 | 36% |
| biped, 10 servos and a motion sensor | 0.24 / 0.30 / 0.24 m/s | 100 / 99 / 100 | 31% |
| spider, 24 small servos | 0.22 / 0.19 / 0.23 m/s | 100 / 100 / 100 | 36% |
| Unitree Go2 | 1.24 / 1.10 / 2.02 m/s | 100 / 100 / 99 | 44% |
| ANYbotics ANYmal C | 1.00 / 0.70 / 0.97 m/s | 100 / 100 / 99 | 31% |

All 24 runs walk. One, the fastest Go2, came back as "WALKS, WITH PROBLEMS" because three of its motors would overheat.

**Can't an agent do this by itself?** Often, yes, and we tried. We asked Claude Sonnet and Claude Haiku for a 20 cm dog and the smallest of five
servos that can carry it, once with itwalks and once without. All four dogs walked. Without it, the two models chose servos with 3 and 11 times the torque; with
it, both chose the SG90, the smallest on the list. That choice also showed us a hole: loose gears made the SG90 dogs slow down or fall, and
itwalks did not check for them. Now it practises with loose gears, and calls one of those two dogs fragile. [Details](validation/).

**What it is not.** It is a simulation: no bending plastic, no cables, no flat battery, and cheap servo clones are often weaker than their datasheet.
**No robot has been built from it yet.** If yours is the first, please open an issue, whether it walked or fell.
A robot that walks here has earned a prototype, not a guarantee.

It does not do wheels, drones or arms. Humanoids are where it stops: Unitree's G1 falls, and Robotis' OP3 only shuffles at 0.09 m/s and
falls when its gears are loose. They need heavier methods, such as reinforcement learning on a GPU.

## How it works

[![The same dog after 1, 4 and 20 seconds of practice](assets/practice.webp)](https://abdumutalipabay0.github.io/itwalks/practice.html)

*The same dog after 1, 4 and 20 seconds of practice.*

1. **The body** is a short JSON file, drawn in its standing pose, with no rotated frames to get wrong.
2. **The idea.** A gait is a sine wave per joint. The search starts with about a dozen numbers about *feet*: how far they step, how high, in which order. Each
   leg's Jacobian turns that into joint angles, so any leg works without its own math.
3. **The search** (CMA-ES) tries 10,000 walks on all CPU cores, 24,000 for two legs: first many gaits briefly, then the best in worse and worse worlds.
4. **The motors** lose torque with speed and have play in their gears, as real ones do, and a gait that averages more than a third of a servo's stall torque loses points.
5. **The exam** uses new worlds, finer physics, and shoves.

The result is a few numbers per joint, which is why it fits on an Arduino. Robots with four or more feet walk without any sensor;
two-legged ones use a cheap MPU6050.

```
itwalks check  robot.json     draw it from four sides, find mistakes
itwalks walk   robot.json     learn, test, export    (--terrain stairs:0.02, slope:10, rough:0.015)
itwalks motors robot.json     find the smallest servo that works
itwalks race   a-walk b-walk  put several walks in one 3D page
```

The robot format is in [robot-json.md](skills/itwalks/references/robot-json.md), with six [examples](skills/itwalks/robots/).

## Help wanted

- **Build one.** A video of a real robot walking on its sketch is worth more than anything else here.
- Servos you have measured yourself: stall torque, no-load speed, weight.
- Robots: a pull request with one JSON file is welcome.

MIT license. Physics by [MuJoCo](https://github.com/google-deepmind/mujoco).
