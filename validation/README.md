# Validation

Everything here is simulation. Laptop with an Apple M6 (12 cores), no GPU.

## Eight robots, three runs each

`results.json` holds every run, with nothing left out. Speeds in m/s; "loose gears" is the speed with free play in every servo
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

## Agents with and without itwalks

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
