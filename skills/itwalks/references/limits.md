# What `limits` says, and how far to trust it

`limits` puts the robot on its servos in the simulation and makes it heavier until its legs give way. Nothing learns. So it answers "will these servos hold it?".
It does not answer "will it walk?". Only `walk` with its exam does.

## The answer, key by key (`--json`)

| Key | Meaning |
|---|---|
| `servos`, `servo` | how many, and which |
| `mass`, `leg` | what was asked: total weight in kg; upper plus lower leg in m, without a first piece that only goes out to the side |
| `feet` | only for legs out to the side: how far a foot stands from the servo that lifts its leg, along the floor, in m |
| `level` | `sinks`: its legs give way. `doubtful`: it stands, walking is doubtful. `race`: worth a try with `walk`. It never means "it walks" |
| `load`, `joint` | how much of its strength the hardest-working servo needs just to stand, and which servo that is |
| `lever` | how far the foot stands from that servo, in m, seen from above |
| `max_kg` | `holds`: the heaviest total that stands. `race`: the heaviest that is worth a try. `null`: even the bare servos and legs are too much |
| `posts` | true: the legs stand like posts, so the servos carry almost nothing. Then `max_kg`, `copies` and `chart` say how strong the drawing is, not the servos: do not pass them on |
| `copies` | the same for servos with 100, 70, 50 and 30% of their strength |
| `chart` | the same for other leg lengths, or with the feet further in and out. `bare`: servos and legs alone, nothing lighter can exist |
| `servo_numbers` | the strength that was used, where it comes from (`basis`), and links |
| `power` | amps of all servos together: `stand`; `walk` and `peak` as [low, high]; `stall`, all of them stalled. An estimate |
| `at_5_volts` | only without `--power`, for servos whose numbers are for 6 V and more: strength, level and `holds` on 5 V |
| `buy` | one voltage and one current for the regulator, and what this voltage changes |
| `supply` | only with `--power`: see below |
| `ours` | sizes that are ours, because nobody gave them. A built-in body comes smaller on 9 g servos and larger on standard ones |
| `published` | for Sesame and Spot Micro: what builders report |
| `link` | the same question on the web page, for a built-in body |
| `says` | the most important things in sentences |

`supply` holds what was understood (`read`) and assumed (`unsure`), a `verdict` (`ok`, `tight`, `no`, `danger`), `dangers`, and what helps (`fix`, best first). `stand`, `walk`, `peak`, `start_up` and `all_stalled` give amps, and
volts and strength at the servos as [bad example, good example] of the same supply. When `shuts_down` is true they are `null`: the supply switches off or limits, and nobody knows the volts. `gives_up` says in words when that happens.
`level` can also be `drops` here: it stands, and goes down when it walks. `alone` is the level on a supply that keeps its volts; `bad_example` and `good_example` are the level at both ends of the range.
A supply that leaves less than half of the strength counts as nothing left, because the chip in the servo stops. That half is our choice.

## Where the border "worth a try" comes from

We trained 64 robots: eight bodies, eight servos, legs from 0.7 to 1.4 times ours, and so much weight that just standing took 18 to 49% of the servos' strength. Each learned once and took the exam once.
How to read the border from the result was written down before the first one started. 19 of the 64, the heavy hexapods, crabs and spiders, had pulled their feet in before they learned, by up to 40% of the way to the hips.

| Standing takes | robots | walked | without any problem |
|---|---|---|---|
| 18 to 25% | 14 | 14 | 12 |
| 25 to 30% | 10 | 10 | 4 |
| 30 to 37% | 15 | 13 | 3 |
| 37 to 45% | 17 | 11 | 0 |
| 45 to 49% | 8 | 3 | 0 |

The border is 37%: there a curve through all 64 says that 4 of 5 walk. So `race` is no promise, and `doubtful` does not mean never. Below about 25% most of them have no problem at all.
Then we drew 40 fresh robots at or below the border. 3 of them failed, all because they barely moved: a biped, a crab and a small dog. 20 had no problem at all.

## When the feet stay where they are

`limits` leaves the feet of spiders, hexapods, crabs and lizards where you say they stand. But 19 of the 64 robots behind the border had pulled theirs in. So we drew 24 more, six bodies on small and
standard servos, feet 3.6 to 13 cm out, standing load between 18% and the border, by a rule written down first. For two of them even the bare servos and legs were too heavy. That left 22 robots whose feet stayed where they were. All
22 walked, 13 without any problem. So the border holds for feet that stay. Most of the 9 with a problem could not get up by themselves, or only with fresh servos.
`walk` still pulls the feet in where it thinks that standing is too hard, and says so. Its estimate is a little too careful for four-legged spiders: the real robot may stand with them further out.

## How exact is "holds"?

The exam stands every robot in many worlds with changed weights. Its answer and ours were compared for 63 cases: they differ by 3% or less in 56 of them, by 11% in the worst one, a spider on long legs.
Real parts never weigh what the drawing says. With 12% less weight than `holds`, 92 of 100 changed robots still stood.

## Compared with robots that people built

Five public cases, with the numbers that their builders gave:

| Case | What happened | We say |
|---|---|---|
| [Spider, 4 legs, 8 Futaba S3003, 0.91 kg, foot 12.7 cm from the lifting servo](https://forum.arduino.cc/t/479774) | could not lift itself; on legs pointing down it walked | `spider8`: sinks. As `dog8`, with legs pointing down: stands, walking doubtful |
| [Hexapod, 18 "20 kg" servos, 5 kg, 38 cm](https://forum.arduino.cc/t/955627) | servos burned while standing | sinks |
| [Spider, 12 SG90, feet 12.5 cm out](https://forum.arduino.cc/t/492845), nobody weighed it, 0.35 kg is our guess | could not push itself up; stood with the feet at 8.5 cm | sinks at 12.5 cm, stands at 8.5, walking doubtful. At 0.4 kg it sinks at 8.5 cm too |
| [4 legs, MG995, 2.5 kg, 8 + 12.2 cm](https://forum.arduino.cc/t/296938) | walks, but wears servos out | `dog`: stands, walking doubtful, 40% load |
| [Hexapod, 18 MG90S that lifted 0.54 kg cm, 0.7 kg](https://habr.com/ru/articles/149038/) | barely stood | sinks. With servos of 1.2 kg cm: stands, walking doubtful |

In one point we were too harsh: at 0.5 kg the last hexapod just managed to stand, and we call it too heavy from 0.46 kg on.
This is no test: we knew these cases, and they are why the tool asks how far out the feet stand. Before, it asked for the length of the legs, pulled the feet in by itself, and called the 5 kg hexapod "worth a try".

## What it does not know

- The way your robot really stands. What counts is how far a foot stands from the servo that lifts it: measure it with a ruler along the floor.
- Your frame: bending parts, loose screws, cables, a battery that hangs to one side.
- Your servos: copies differ more than anything here. [Test one](servos.md) before you buy eighteen.
- Holding. Friction in the gears helps a servo to hold more than it can lift. For six DYNAMIXEL servos somebody measured how much, and there we use it, up to their stall torque. For all others we count what
  they lift, so a robot that you set on its feet may stand a little heavier than we say.
- Low bodies. A robot counts as standing while its trunk keeps three quarters of its height. One that stands wide and low loses that with a small sag, even if its servos could still hold it.
- Heat over a long time. It counts a servo as too hot when standing takes more than half of its strength.
- Nobody has built a robot from these limits yet.

## Amps

For walking we took the middle 80% of the 51 walks that passed: all servos together used 14 to 22% of their strength on average, and 24 to 43% at the hardest moment. On top comes what a servo draws just to turn.
This is a simulation; nobody measured a real robot against it.
