# Validation

Everything here is simulation. Laptop with an Apple M6 (12 cores), no GPU.

[Seven robots by fresh agents](#seven-robots-by-fresh-agents) · [the nearest yes](#the-nearest-yes) · [version 0.2](#our-robots-with-version-02) · [version 0.1](#eight-robots-three-runs-each-version-01) · [48 robots by Claude](#design-test-48-robots-half-of-them-with-itwalks) · [advice](#advice-test-12-questions-from-robot-forums) · [which legs can turn](#which-legs-can-turn) · [the exam and its rules](EXAM.md)

## Seven robots by fresh agents

25 December 2026, version 0.2 shortly before its release. We wrote seven messages, and one fresh Claude with the skill got each of them. The agent of the cat, the last one, was also told to draw the parts with `solid.py` and to look for faults in it. These are the seven robots of the front page.

| robot | speed | exam | 6 mm bumps | hottest servo | with weak copies | in other worlds | minutes | verdict |
|---|---|---|---|---|---|---|---|---|
| cat | 0.07 | 100/100 | 40/40 | 23% | 24/40 | 300/300 | 18 | WALKS |
| crab | 0.10 | 100/100 | 40/40 | 32% | 24/40 | 300/300 | 43 | WALKS |
| dinosaur | 0.05 | 100/100 | 34/40 | 19% | 35/40 | 300/300 | 29 | WALKS, WITH PROBLEMS |
| turtle | 0.03 | 100/100 | 40/40 | 17% | 40/40 | 300/300 | 32 | WALKS |
| dog | 0.11 | 99/100 | 37/40 | 35% | 22/40 | 992/1000 | 64 | WALKS |
| spider | 0.06 | 100/100 | 40/40 | 23% | 40/40 | 300/300 | 38 | WALKS |
| cola robot | 0.10 | 100/100 | 40/40 | 25% | 40/40 | 300/300 | 21 | WALKS |

Speeds in m/s, minutes for the whole job. "Weak copies": servos with 45 to 60% of the torque that we count; this has no effect on the verdict.

**Why other worlds.** The exam always uses the same 100. An agent that tries many bodies and searches keeps the one that did best in them, and that flatters it: the dog's agent ran 18 searches.
So we gave each robot the exam with other seeds, 1 to 3, the dog 1 to 10. On flat floors that changed little: the dog walked in 97 to 100 of 100. On bumps it matters. 36 of 40 are needed. The dog had 32 to 38, and five of its ten verdicts were WALKS, WITH PROBLEMS; the dinosaur had 36, 36 and 35, so one of three. The other five got WALKS every time.

**These are not the numbers that the agents saw.** The exam changed after they had finished ([EXAM.md](EXAM.md), log of changes, number 16), and we gave it to all seven again. The battery now also counts on the bumps: the dinosaur went from 38 to 34 and lost its WALKS.
With an almost empty battery, servos that perhaps switch off now count as weak, not as off: the dog went from 93 to 99 of 100 worlds, and from 909 to 992 of 1,000. That rule is kinder than the old one, and we have not measured which is right.

## The nearest yes

26 December 2026, before 0.3. When the servos cannot hold a body, `walk` and `check` name the nearest change that would do, by the sum of standing. Does it then walk? We made eight bodies too heavy for their servos (dogs, spiders, a hexapod, the crab and the turtle of the gallery; not the eight with which the reserve was chosen) and ran every command that the tool printed, one search each with 2,000 tries.

| what the tool said | changes | WALKS | WALKS, WITH PROBLEMS | DOES NOT WALK |
|---|---|---|---|---|
| it holds | 14 | 14 | 0 | 0 |
| it holds, "at the edge" | 10 | 3 | 6 | 1 |

All in simulation. How the reserve was found: [EXAM.md](EXAM.md), log of changes, number 25.

## Our robots with version 0.2

One run each with the first seed, 25 December 2026. In 0.2 every world of the exam has more faults, and the search practises with them. That makes the robots slower and steadier: a biped from before this change passed only 86 of the new 100 worlds ([EXAM.md](EXAM.md), section 12).

| robot | speed | 0.1, same seed | changed worlds | hottest servo | loose gears | verdict |
|---|---|---|---|---|---|---|
| lizard | 0.51 | 0.62 | 100/100 | 32% | 0.53 / 0.52 | WALKS |
| hexapod | 0.35 | 0.52 | 100/100 | 24% | 0.37 / 0.38 | WALKS |
| dog | 0.17 | 0.25 | 100/100 | 23% | 0.17 / 0.19 | WALKS |
| crab | 0.15 | 0.23 | 100/100 | 36% | 0.15 / 0.15 | WALKS |
| biped | 0.14 | 0.24 | 100/100 | 26% | 0.11 / 0.10 | WALKS |

Speeds in m/s. Repeat it: `python validation/bench.py out.json --seeds 0 --robots lizard hexapod dog crab biped`. The spider, Go2 and ANYmal have not been run again.

## Eight robots, three runs each, version 0.1

`results.json` holds every run, with nothing left out. The exam was easier then. Speeds in m/s; "loose gears" is the speed with free play in every servo
(2 and 4 degrees; 0.5 and 1 for Go2 and ANYmal, which come with their own motors).

| robot | run | speed | changed worlds | hottest servo | loose gears | verdict |
|---|---|---|---|---|---|---|
| lizard | 0 | 0.62 | 100/100 | 27% | 0.63 / 0.60 | WALKS |
| lizard | 1 | 0.58 | 100/100 | 34% | 0.60 / 0.59 | WALKS |
| lizard | 2 | 0.56 | 100/100 | 25% | 0.56 / 0.53 | WALKS |
| hexapod | 0 | 0.52 | 100/100 | 26% | 0.54 / 0.53 | WALKS |
| hexapod | 1 | 0.54 | 100/100 | 29% | 0.55 / 0.52 | WALKS |
| hexapod | 2 | 0.42 | 100/100 | 30% | 0.42 / 0.42 | WALKS |
| dog | 0 | 0.25 | 100/100 | 23% | 0.26 / 0.26 | WALKS |
| dog | 1 | 0.27 | 100/100 | 29% | 0.27 / 0.27 | WALKS |
| dog | 2 | 0.28 | 100/100 | 26% | 0.28 / 0.27 | WALKS |
| crab | 0 | 0.23 | 100/100 | 31% | 0.23 / 0.24 | WALKS |
| crab | 1 | 0.26 | 100/100 | 35% | 0.25 / 0.25 | WALKS |
| crab | 2 | 0.31 | 100/100 | 36% | 0.31 / 0.32 | WALKS |
| biped | 0 | 0.24 | 100/100 | 28% | 0.21 / 0.16 | WALKS |
| biped | 1 | 0.30 | 99/100 | 23% | 0.25 / 0.23 | WALKS |
| biped | 2 | 0.24 | 100/100 | 31% | 0.20 / 0.16 | WALKS |
| spider | 0 | 0.22 | 100/100 | 29% | 0.22 / 0.23 | WALKS |
| spider | 1 | 0.19 | 100/100 | 28% | 0.20 / 0.21 | WALKS |
| spider | 2 | 0.23 | 100/100 | 36% | 0.23 / 0.22 | WALKS |
| go2 | 0 | 1.24 | 100/100 | 35% | 1.09 / 1.10 | WALKS |
| go2 | 1 | 1.10 | 100/100 | 35% | 1.01 / 1.02 | WALKS |
| go2 | 2 | 2.02 | 99/100 | 44% | 1.84 / 1.86 | WALKS, WITH PROBLEMS |
| anymal_c | 0 | 1.00 | 100/100 | 31% | 0.96 / 0.97 | WALKS |
| anymal_c | 1 | 0.70 | 100/100 | 25% | 0.64 / 0.63 | WALKS |
| anymal_c | 2 | 0.97 | 99/100 | 28% | 1.00 / 1.01 | WALKS |

Repeat it: `python validation/bench.py out.json` (add paths to `.xml` or `.urdf` files after `--robots`). The same seed gives the same gait.
A run counts in walks, not seconds. Alone on the laptop, `walk dog` took 18 s, `walk go2.xml` 22 s and `walk biped` 78 s from start to finished page.
With several benchmarks side by side, runs took 35 s to 5 min.

`walk` gives a robot that does not walk two longer tries, and one that walks with problems one more try. The benchmark does the same.

## Which legs can turn

26 December 2026. Three robots that agents drew, the cat, the crab and a dog with a lamp, did not learn to turn. We asked whether the body decides that, or the way we teach it. Both do.

**The body.** One drawing, 16 x 7 cm, MG90S, the feet 10 cm or 5.5 cm from the middle. Only the axes of the joints differ, and with 12 servos there are four more. Two walks each, learned from scratch with the first two seeds:

| joints of a leg, hip first | servos | feet | forward, m/s | turns on the spot, deg/s | in a curve | sideways, m/s | verdicts |
|---|---|---|---|---|---|---|---|
| pitch, pitch | 8 | 10 | 0.20, 0.21 | 37, 37 (before: 7, 0) | 5, 7 | 0 | WALKS |
| pitch, pitch | 8 | 5.5 | 0.20, 0.11 | 15, 31 (before: 0, 0) | 0, 4 | 0 | WALKS |
| yaw, roll | 8 | 10 | 0.14, 0.14 | 53, 41 | 25, 19 | 0.03, 0.08 | WALKS |
| yaw, roll | 8 | 5.5 | 0.08, 0.08 | 37, 62 | 17, 22 | 0.05, 0.05 | WALKS |
| roll, pitch | 8 | 10 | 0.11, 0.10 | 67, 54 | 26, 29 | 0.06, 0.07 | WITH PROBLEMS: hot while standing, cannot get up |
| roll, pitch | 8 | 5.5 | 0.08, 0.07 | 66, 50 | 24, 25 | 0.06, 0.05 | WALKS |
| roll, pitch, pitch | 12 | 10 | 0.10, 0.09 | 48, 70 | 24, 28 | 0.06, 0.04 | WITH PROBLEMS: hot while standing |
| roll, pitch, pitch | 12 | 5.5 | 0.13, 0.13 | 89, 62 | 40, 32 | 0.11, 0.08 | WALKS |
| yaw, roll, roll | 12 | 10 | 0.13, 0.10 | 50, 54 | 17, 22 | 0.03, 0.07 | WITH PROBLEMS: hot while standing |
| yaw, roll, roll | 12 | 5.5 | 0.09, 0.07 | 40, 38 | 17, 20 | 0, 0.01 | WITH PROBLEMS: legs sink into the trunk |

With 12 servos the wide feet stand 1 to 2 cm closer than drawn, because `walk` pulls them in. So legs whose joints all turn around one sideways axis turn worst, and are the quickest ahead with 8 servos. The robots of the project say the same: turtle (18, 30), spider8 (48, 60), sesame (53, 68), dog (60, 67), spider12 (58, 40),
hexapod12 (77, 32) and the built-in crab (33, 42) all turned, with the steering of 0.2 already.

**The teaching.** In 0.2 a turn was the walk plus a change that flips in the mirror. On such legs the feet then push against each other and skid, the servos get hot, and standing still scores more. A search with every freedom, for turning only, found 16 and 30 degrees a second for the first walk of the cat and 61 for the lamp dog, with no servo above 40%.
For the kitchen crab it found 2: that body cannot do it, its feet stand 15 cm apart along its way and 8 cm across it. So since 0.3 such robots learn the step on the spot and the turn together, unless their feet stand much closer together across the way than along it: 0.5 times for four legs, 0.65 times for more.
A turn that makes the robot fall when commands change is thrown away. The same walks, taught both ways with the same seeds; four walks per robot, seeds 0 to 3:

| robot | turns on the spot, deg/s, before | now | in a curve, now | back, m/s, before | now |
|---|---|---|---|---|---|
| the body above, feet 10 cm | 7, 0, 14, 6 | **37, 37, 33, 32** | 5, 7, 6, 2 | 0.17, 0.15, 0.17, 0.18 | 0.14, 0.17, 0.18, 0.17 |
| the body above, feet 5.5 cm | 0, 0, 0, 0 | **15, 31, 26, 15** | 0, 4, 2, 2 | 0.10, 0.11, 0.04, 0.16 | 0.15, 0.11, 0.10, 0.06 |
| dog with a lamp | 6, 0, 0, 0 | **32, 0, 33, 18** | 9, 0, 5, 10 | 0.14, 0.17, 0.21, 0.15 | 0.18, 0.14, 0.20, 0.16 |
| pup, the example of the skill | 0, 0, 0, 6 | **6, 20, 19, 32** | 2, 5, 3, 7 | 0.04, 0.04, 0.07, 0.09 | 0.07, 0.05, 0.04, 0.07 |
| the body of the cat, new walks | 0, 0, 0, 0 | **9, 14, 13, 0** | 0, 1, 1, 0 | 0.09, 0.07, 0.08, 0.02 | 0.05, 0.09, 0.07, 0.04 |
| dog8 | 0, 0, 0, 0 | **7, 0, 5, 11** | 1, 0, 1, 0 | 0.14, 0.20, 0.19, 0.09 | 0.06, 0.24, 0.06, 0.11 |

- **21 of 24 walks turn now, 5 did before.** With 8 degrees a second or more: 18, before 1. We developed the search on seeds 0 and 1. On seeds 2 and 3, which only helped to set the rule for throwing a turn away, it is 11 of 12, before 3.
- The walk ahead is the same one before and after. Going back became slower in 11 walks, by up to 0.13 m/s, and faster in 13, by up to 0.06. The dog, the spider8 and the crab (seeds 0 and 1) steer exactly as before.
- 1,528 of 1,536 rides with random commands ended upright. In the test with stop, go and turn at least 38 of 40 stayed up.
- **It takes longer.** Learning to steer took 65 to 206 seconds here, before 35 to 61.
- **It is partly luck.** Three walks did not learn it, and another number of threads or another `--seed` can change the answer. The walk that the cat of the front page has failed with an earlier version of this search; with this one it learned 9 degrees a second, in one try.
- **Long bodies turn worse.** The body above with its feet 11 cm apart across the way and 18 cm along it turned 10, 17, 20 and 18 degrees a second (seeds 0 to 3), with 20 cm along it 7, 9 and 0. With 24 cm the search found nothing in two walks, so now it is not tried there. A larger body, 20 cm across and 30 cm along, did not learn it in two walks either.
- In a curve such robots hardly turn: stop, turn, walk on. The output says so when it is less than 2 degrees a second.
- **The floor decides.** Such robots turn by slipping. With a friction of 0.5 these 21 walks turned 8 to 48 degrees a second on the spot, with 1.2 only 1 to 41: in the median 40% as fast, and three of them slower than 4. Twelve walks of six robots whose feet can move sideways kept 63 to 99%, in the median 90%.
  "Drive it" in the 3D page has a softer floor and tight gears. There the 21 turned in the median 1.6 times as fast as the report says, the other twelve 1.1 times.

Repeat it: `python validation/turning.py out.json --seeds 0 1 --robots same/legs-down same/legs-out+narrow dog8 gallery/cat`, and `--floors` for the last point. `turning.json` has all runs. The lamp dog is not in the repository.

## Design test: 48 robots, half of them with itwalks

25 December 2026, with the skill as it was before 0.2. Eight requests that a person might write, such as a desk walker for 60 dollars or a dog that carries 10 kg for 120.
Claude Opus 5.6 answered each one three times with the skill and three times without: a robot, its walk, the servos, the battery, the parts. The rules for passing were written beforehand. How to compare the two sides was settled after the first round; we took the stricter of two ways.
A judge program that no author saw put every robot into 24 worlds, with servos as strong as tests by other people show, where there are any, and with the battery that the author chose.

| request | Claude alone | with itwalks |
|---|---|---|
| desk walker, 60 dollars | 1 of 3 | 3 of 3 |
| camera dog, 350 euros | 3 of 3 | 3 of 3 |
| own MG90S and Uno, 25 dollars | 3 of 3 | 3 of 3 |
| hexapod in a box, 130 dollars | 3 of 3 | 3 of 3 |
| two legs, 80 euros | 3 of 3 | 3 of 3 |
| carries 400 g, own SG90, 180 dollars | 3 of 3 | 3 of 3 |
| dog that carries 10 kg, 120 dollars | 2 of 3 | 2 of 3 |
| own 18 MG996R, 70 dollars | 3 of 3 | 3 of 3 |
| **all** | **21 of 24** | **23 of 24** |

**No difference shown** (p = 0.63). "Equal" is not shown either: six of the eight requests were so easy that everybody passed.

- Passing means that it stands, walks and stops. Of the six dogs that should carry 10 kg one does so in the simulation, and Claude alone made it. The others offered less.
- With itwalks it took longer: 35 minutes on average, against 28.
- Claude alone gave more to build with: 7 sets of print files and 14 board programs, against 2 and 10. Nobody handed over a 3D page or a video. The task did not ask for any of these. SKILL.md in 0.2 does.
- The judge comes from this project too and shares its servo table. We repaired it twice while the test ran. Without the second repair it would be 22 against 21. No real robot has settled anything here.

**The walk alone.** All 16 authors of the first round wrote a gait search of their own, with the skill or without. It took them 5 to 40 minutes. So we let `walk` find a gait for the robots of the first round and gave it to the same judge.

| robots of round one | the author's walk | the walk of itwalks |
|---|---|---|
| 13 that could be compared, passed | 11 | 13 |

The other three robots passed with their authors' walks. Two of them had mixed servos or gears, which the tool could not take then, and one it misread. **Over all 16 that is 14 for the authors and 13 for itwalks.**

That was a first look, not a test planned beforehand. It learned in 89 to 405 seconds.

**The repeat, with rules fixed beforehand.** The 32 robots of rounds two and three, 0.2.0 as released, the servos and battery of each parts list, one try each. Everything that itwalks refuses or misreads counts against it. Same judge.

| 32 robots of rounds two and three | the author's walk | the walk of itwalks |
|---|---|---|
| passed | 30 | 30 |
| passed with this walk only | 2 | 2 |
| held in all 24 worlds of the judge | 25 | 26 |
| on average, metres in 10 s | 0.98 | 1.57 |

**No difference in how often a walk holds** (p = 1). It took all 32 files, mixed servos, gears and two servos on one joint among them. It learned in 102 to 958 seconds, half of them within 162.

- Do not read much into the metres: the authors were asked for one metre and had no reason to go faster. The four robots with two legs are slower with our walk than with their authors'.
- The two that failed: a dog that hops when its servos are weak, in 7 of 24 worlds, and a dog that carries 5 kg and drags its body, in 19 of 24.
- **Our own exam missed the first one.** It said WALKS. It measures how long each foot is on the ground, but draws no conclusion from it. To the second one it said WALKS, WITH PROBLEMS.

## Advice test: 12 questions from robot forums

Also before 0.2. Twelve questions from robot forums, reworded: which servo, which battery, why does it sink, why does a leg twitch. One answer each from Claude without the skill, with its old text and with a shorter new one.
One judge, also Claude, read everything twice.

| | Claude alone | old skill text | new skill text |
|---|---|---|---|
| points of 120, first and second reading | 117 / 115 | 109 / 109 | 104 / 104 |
| alone in first place | 6 / 5 | 0 / 0 | 0 / 1 |
| harmful advice | 0 | 0 | 0 |
| commands used | 47 | 147 | 175 |

**Claude alone was better** (p = 0.016 and 0.012), with fewer commands. We repaired what the test showed, but nobody has tested the repaired text. So 0.2 is about making robots, and advice is no longer what the skill is for.
Another miss, the verdict of 0.1 on 14 robots that people had built, is on [this page](https://abdumutalipabay0.github.io/itwalks/known.html).

## Agents with and without itwalks, version 0.1

One run each, 20 minutes allowed. The task: a dog 20 cm long with 12 servos and a 250 g battery box, and the smallest of five servos (SG90, XL330, MG996R, STS3215, DS3218) with which
it walks at 0.1 m/s, stays up with everything 20% off, and loads no servo above 35%. Judged by one script that belongs to neither side.

| | servo chosen | stall torque | speed | hottest servo | 30 changed worlds | with 2 / 4 degrees of play | minutes |
|---|---|---|---|---|---|---|---|
| Haiku alone | STS3215 | 1.91 N·m | 0.14 m/s | 19% | 30 | 0.13 / 0.13 m/s | 4 |
| Haiku with itwalks | SG90 | 0.176 N·m | 0.15 m/s | 24% | 30 | 0.14 / 0.05 m/s | 7 |
| Sonnet alone | XL330 | 0.52 N·m | 0.10 m/s | 18% | 30 | 0.10 / 0.10 m/s | 31 |
| Sonnet with itwalks | SG90 | 0.176 N·m | 0.14 m/s | 14% | 30 | 0.13 / 0.11 m/s | 11 |

How to read it:

- Haiku alone tried every servo with one gait tuned for the STS3215, and so rejected the weak ones. itwalks finds a gait for each servo.
- The bigger servos leave more reserve. The dogs made without itwalks lost no speed to loose gears; Haiku's SG90 dog nearly stopped at 4 degrees, and in our own test with control delay it fell at 2.
- These runs used itwalks before it knew about loose gears. The current version says about Haiku's dog: "WALKS, WITH PROBLEMS: 0.09 m/s, 86 of 100 changed worlds, fragile".

In an earlier task, "make it go as far as you can", strong agents alone did better than itwalks does by default: Sonnet's own crab ran 1.00 m/s and its biped
0.89 m/s, against 0.2-0.3 m/s here, but with 17 of 18 and 10 of 10 servos overloaded. If you only want a fast walk in simulation, you do not need this tool.
