# The itwalks exam, version 3

What a robot has to pass before itwalks says WALKS, and why each limit is where it is. Everything here is simulation; no robot has been built from it yet.
`itwalks walk` gives this exam to the gait it found, `itwalks exam robot.xml controller.py --trust --servo MG90S` to anybody's.

Written before it was run on more than one robot (development used the dog only). Every later change is in the log at the end, with what had been seen when it was made.
No threshold was fitted to robots that somebody built: each one comes from a calculation, a data sheet or a published measurement.
All numbers live in one place in the code: the dict `EXAM` in `skills/itwalks/scripts/itwalks_core/rules.py`.

A verdict is one of
- **DOES NOT WALK**: at least one "fails" rule below holds.
- **WALKS, WITH PROBLEMS**: no "fails" rule, at least one "problem" rule.
- **WALKS**: neither. In every group of changed worlds at least 90% kept walking.

Why 90% and 50%: the robot somebody builds is one draw out of the changed worlds. Below 50% the copy on the bench more likely falls than
walks, so the headline must be DOES NOT WALK. 90% means nine builders of ten succeed; with 100 worlds the sampling error at 90% is 3 points.

## 1. The changed worlds: all faults at once, in every world

100 worlds, 10 s each, 5 ms steps. Every world has all of these, drawn anew:

| Fault | Range | Reason |
|---|---|---|
| friction | 0.5 to 1.2 | rubber or TPU feet on wood, tiles, short carpet. Bare smooth plastic on laminate is worse (0.2 to 0.4): see test 2 |
| mass of every part | x 0.8 to 1.2 | infill, screws, glue and cables that nobody weighed |
| strength of every servo | x 0.7 to 1.0 | copper at 100 C has 29% more resistance (0.39% per K), so 23% less stall torque; a battery and leads that sag 10% take another 10%: 0.77 x 0.9 = 0.69. With `--power` the sag is computed instead, see section 9a: x 0.77 to 1.0, times what the volts leave |
| servo stiffness | full torque at 5 to 10 degrees of error, one value per world | no data sheet states it; the search assumes 8. The dead band alone is 0.5 to 0.9 degrees, and a loop that saturated below about 5 would hunt with 2 degrees of play. An assumption, not a measurement |
| floor | contact time constant 10 ms (`solref` 0.01 1), round (elliptic) friction cone, `impratio` 5 | MuJoCo's default floor gives way over 20 ms, as long as a control step; rubber on wood is much stiffer, and 10 ms is the stiffest that 5 ms steps can carry. MuJoCo's default is a pyramid, which grips up to 41% better or worse depending on the direction; real friction does not know directions |
| delay | 0, 20 or 40 ms | a 50 Hz pulse waits up to 20 ms, and the servo's own loop and rotor need 10 to 20 ms more |
| gear play | 2 degrees in every joint | one course text gives 2 to 4 degrees for SG90/MG90S (no method stated); the electric dead band alone, 5 to 10 us in the sheets, is 0.5 to 0.9 degrees. A robot that brings its own motors (no servo stated): 0.5 |
| nudge | 0.2 m/s, from any side, over 0.1 s, at a random moment from 4 to 7 s | a push with a fifth of its own weight for a tenth of a second (0.2 m/s / 0.1 s = 2 m/s2 = 0.2 g): a finger, a tugging cable, a toe that catches an edge. For scale, the capture-point limit of a small biped, half sole width x sqrt(g / height of the mass) = 0.035 x sqrt(9.81 / 0.2) = 0.25 m/s, so a sound biped just survives it standing |
| sensor noise | 0.01 rad (0.6 degrees) tilt, 0.05 rad/s rates | an MPU6050 on a shaking body, after a complementary filter |
| start pose | 0.03 rad per joint | nobody places a robot exactly |

A world counts as **walked** if the robot is up after 10 s and went at least 30% of the ideal distance and a quarter of its own height.
It counts as **calm** if the robot was still up when the nudge came.

- fails: calm < 50%. It falls by itself, nobody touched it.
- fails: walked < 50%, for the reason given above under "Why 90% and 50%".
- fails, on `--terrain`: in the ideal world it did not even come to where the stairs, the slope or the rough ground begin (0.35 m ahead). A changed world in which it did not get there does not count as walked.
- problem: walked < 90%. The text says whether the nudge does it or the robot falls by itself.

## 2. Standing and getting up

**Holding the pose.** The robot is put in its standing pose and told to stay there for 4 s, on a floor without grip (friction 0.1) and with
grip (1.0), at full strength and with every servo at 70%, masses +-20%, gears loose, 16 worlds for each of the four combinations. The floor without grip is the point: splayed legs push
outward, a floor that grips pushes back, and that sideways force carries part of the moment that the hip and knee servos have to carry
as soon as one foot slips or is lifted. For a foot at horizontal distance a and height h from the joint the servo needs F x a - F_side x h;
with friction 1, a = h needs no torque at all, without friction it needs all of F x a. It counts as held if the trunk is up after 4 s
with at least 75% of its standing height.

- fails: at full strength less than half of the worlds hold it, on either floor. Lifting it by hand does not help: it sinks again.
- problem: less than 90% hold it at 70% strength (a hot servo and a sagging battery, see the table).
- the average torque while holding goes through the heat rule (test 3): standing is a load without a pause.

**Getting up.** From lying on the trunk, legs folded so that the feet stay under their standing places, up to the standing pose in 2.5 s, on
a slippery (0.3) and a grippy (1.2) floor, at full strength and at 70%. If the joints cannot fold far enough for the trunk to reach the
floor, it starts as low as it can go. It counts as up if after another 1.5 s the trunk is above 85% of its standing height and within 25 degrees
of level. This is where the levers are longest: thighs are nearly horizontal.

- never fails by itself: a person can lift a robot into its pose, and then test "holding" decides.
- problem: less than 90% get up at full strength (lift it by hand, and after any fall too), or only at full strength (then a warm servo or a
  tired battery keeps it down). One text or the other, not both.
- robots with fewer than 4 feet are not asked: nobody expects a small biped to rise from its belly. The result is null and the report says it.

**On its knees.** For robots with four or more feet. In the ideal world, every time that a leg touches the floor it is asked where: a leg is on its knee if the floor touches a part above its last one, or the last one less than **half** way
from its joint to its far end (the straight distance, at the nearest point that touches). Two and three legs are left out, because they stand on flat feet right under the last joint, and so is every leg with three joints around
parallel axes: hip, knee and ankle, so its last part is a foot, and the end of the shin may touch beside it.
- problem: more than **10%** of the time. The simulation does not mind, but on a table the horn and the case of the knee servo would scrape along the ground, and nobody means such a walk by "it walks". Not "fails": it does get on.
- `check` and `walk` say it before the search, from the standing pose alone. That is a note, not a verdict: a walk can get up from there.

## 3. Heat

Current is proportional to torque and heat to its square, so the average is a root mean square of torque over stall torque, x.

*What makers allow for long.* STS3215 7.4 V: rated 5 of 19.5 kg cm and 650 of 2500 mA: 26%. STS3215 12 V: rated 10 of 30 kg cm, 0.9 of 2.7 A: 33%.
ROBOTIS XL-320 manual: robots designed for loads of 1/5 of stall or less. Pololu, for brushed gearmotors in general: 25% of stall or less, and a stall
does damage "on the order of seconds". So nobody promises more than a third.

*Calculation* (a small script that is not in the repository): heat goes winding -> motor can -> servo case -> air. Motor values of a maxon A-max 16 as a stand-in (5.5 K/W winding to can, 3.6 s;
can 165 s), case cooled by still air at 10 W/m2K, copper resistance rising with temperature, 25 C room. Minutes until the winding is at 100 C, the
limit in small-motor data sheets (85 to 125 C):

| average / stall | 0.25 | 0.33 | 0.36 | 0.40 | 0.45 | 0.50 | 0.60 | 1.0 |
|---|---|---|---|---|---|---|---|---|
| SG90, MG90S | never | never | never | never | never | 23 or never | 7 to 9 | 0.8 |
| MG996R | never | never | never | 16 | 8 | 4 | 1.4 | 0.1 |
| STS3215, 7.4 V | never | 11 | 7 | 3 | 2 | 1 | 0.5 | 0.1 |
| XL430, XL330 | never | 18 or never | 10 to 24 | 5 to 9 | 2 to 4 | 1.4 to 2.4 | 0.6 to 1 | 0.1 |

(The 12 V STS3215 comes out hotter than its maker's rating allows, 1.6 minutes at 33%, so the model errs on the hot side there.)
*Bench.* A stalled 37 mm gearmotor (NeveRest 40, 12 V) failed after 2:54 min in AndyMark's report (read only as a search excerpt). One owner's MG996R settled at a
60 C case after 20 minutes "under a load" of unknown size.
Three independent tests at a stated share were found (rows of `servos-measured.csv`), and they do not agree with each other:
- A Waveshare MG90S, swinging through +-90 degrees with half of "its maximum torque", failed after about 15 minutes ([Dewesoft](https://dewesoft.com/blog/servo-motor-comparison-accuracy-efficiency)). The table above says 23 minutes or never,
  so at the one point where a cheap small servo was tested the calculation is too kind. One copy; the page gives neither that maximum in N m nor the cause. If it means the listing, the load was about three quarters of the 1.2 kg cm that we count.
  In the same test an SG90 swung 0.083 N m, 67% of what we count, for an hour and lived.
- MG996R in an arm at "approximately 50% of the rated torque": a 55 C case after 30 minutes, none failed ([paper](https://iieta.org/journals/jesa/paper/10.18280/jesa.580813)). The table says 4 minutes at 0.50. The paper does not say which torque it calls rated, and an arm pauses.
- An STS3215 12 V held half of its stall torque for an hour at 48 C ([robonine](https://robonine.com/testing-of-feetech-sts3215-servomotor-backlash-repeatability-and-torque/)). It held still, it did not swing.

The two limits below stay. One failed copy cannot move them, but nobody should read "36% is fine" as "49% lasts": the MG90S is the servo of most small robots here, and at half it lasted a quarter of an hour.

- problem: any servo above **36%** (the makers' third, plus 3 points for the spread between worlds). The time to overheating is minutes.
- fails: any servo above **50%**, walking or standing. Four times the heat of a servo at its 25% rating; a standard servo then has 1 to 4 minutes, and its torque
  sinks by a quarter on the way. That is a moment, not a walk.

The number judged is the larger of the ideal run and the mean over the changed worlds, per servo, as torque in N m over the *listed* stall torque: a servo that is weak because it
is warm or its battery low still needs the same current for the same torque, and the resistance of warm copper is already in the calculation above. Only for weak copies
(test 4) the share of their own, smaller stall torque counts.

## 4. Weak copies

Servos sold under a known name often give less than the listing. Two buyers with a test rig measured 10 kg cm at 6.5 V on MG996R sold as 13 to 15: 67%.
Hot and on a sagging battery (x 0.7) that is 47%. So: 40 worlds with all faults, every servo at **45 to 60%** of the listed torque.
And one ladder: servos that lift only 90, 80, ... 30% **on the bench**, where they are cold. Each step is the exam in small with such a servo in every joint: 20 worlds of section 1 with all its faults, its strength between 77 (without a battery 70) and
100% of that step, the battery with the amps that a weaker servo asks for, rotor and friction as small as for a servo that was typed in with `--servo-test`. A step is fine if at least 18 of 20 walk, if it holds the standing pose of section 2 on both floors in
half of 8 worlds, and if no servo is above 45% of its own stall torque, walking or standing (the 50% of section 3, with a tenth to spare: whoever repeats it draws other worlds). The lowest step that is fine, with all above it fine too, is "passes down to",
`works_down_to` in `result.json`.

It becomes the sentence under the verdict: **"Needs servos that lift at least 240 g at 4 cm on 5 V: test one first."** (`must_lift`: that share of the strength counted, in grams at an arm that a bottle of water and a kitchen scale can take, rounded up to two digits.
No step fine: all that was counted, there is no reserve.) It is a floor, not a comfortable figure: with servos of just that strength the full exam often says WALKS, WITH PROBLEMS, because a servo passes 36% (the cat at 240 g: 41% while it stands). How strong the servos in the shop are is the greatest unknown in this exam, and this turns it into a test of five minutes.

- no effect on the verdict: the verdict is about the servo that was named. It is its own line: "With cheap copies: kept walking in k of 40, hottest servo x%".

## 5. Stop and go, and turning

40 worlds with all faults: walk 4 s, stand 2.5 s, walk 4 s; if the gait can steer, then turn left 2.5 s, stand 1 s, turn right 2.5 s. The first stop comes at another
moment of the step in every world (0 to 1 s later). Nobody can use a robot that cannot be stopped.

- problem: less than 90% stay up. The text says when most of them fell: stopping, starting again or turning.
- problem: less than 90% of those that stay up walk again (30% of the ideal speed over 3 s), or it creeps at more than half its walking speed while told to stand.
- a controller that has no way to be told to stop: problem.
- robots with learned steering also keep the older test of 64 rides with random commands; below 90% upright is a problem.

## 6. Small bumps, and extra weight

Bumps: 40 worlds with all faults on a floor whose height changes at random between 0 and **6 mm** every 2.5 cm. 6 mm is a phone cable, a door strip,
the edge of a rug. It is not scaled with the robot: floors do not shrink for small robots.
- problem: less than 90% keep walking: "flat floors only".

Extra weight: on top of the trunk (its centre 2 cm above the highest point), in steps of 10, 20, 30, 40, 50, 75, 100% of the robot's weight, 16 worlds each with
all faults. A step holds if at most 1 of 16 stops walking, half the speed remains and no servo passes the heat limit of 36%. The highest step is then checked in
48 new worlds and must reach 90%; if not, one step down and again. "Can carry" is what passed that second test.

## 7. How slow is still walking

v is the smaller of the ideal speed and the median over the changed worlds. L is the longer of the body length and the height.
- fails: v < 1 cm/s or v < 0.05 L/s. In ten seconds it has not moved half of its own length.
- problem: v < 2 cm/s or v < 0.1 L/s. Reason for 2 cm/s: 2 degrees of play in hip and knee let a foot at the end of a 13 cm leg wander 2 x 4.5 = 9 mm. Steps have to be about
  twice as long as that before they count as steps and not as play; at one step per second that is 2 cm/s. Reason for 0.1 L/s: its own length in ten seconds.

## 8. What stays from version 1

Ideal world (falls: fails). Finer physics, 1 ms steps, elliptic friction: less than 60% of the distance or a fall is a problem. Trunk on the floor, sliding feet, the battery's weight:
problems. Shove strength and twice the gear play: reported only.

## 9. Somebody else's robot: `itwalks exam robot.xml controller.py --trust`

Taken from the files: shape, masses, joint axes and ranges, standing pose (`--stand`, else key `home` or the first key), the controller. Replaced, and listed in the output:
- the servo: stall torque, no-load speed, rotor inertia, gear friction, stiffness (full torque at 8 degrees), unless `--keep-servo`;
- gravity, air and wind, contact softness, friction, time step, contact pairs with their own friction, `gravcomp`, damping on the free joint;
- the file's own floor and everything else that is fixed to the world, also equality constraints that hold the robot to the world.
The controller sees tilt, heading and turning rates with noise, and joint angles; position and velocity over the floor are held constant, because nothing on a small robot measures them.
Reported: whether the controller needs a motion sensor and joint angles. Joint angles with a servo that has no data line back: problem.
- fails: the file weighs less than its servos alone. Such a robot cannot be built, so no result about it means anything.

**The controller** is taken as it is. `act()` may take `t` alone, or `t, qpos, qvel`, or a stick (`forward`, `side`, `turn`), or `model, data`; it may return a list or `{joint: angle}`. Without `forward` it keeps its own clock.
The exam asks it for 30 s what it commands while nothing moves, and finds when it begins to walk and when it stops. The time before the walk is simulated and counts for nothing: not for metres, heat or amps, and the nudge
comes 4 to 7 s after the walk began. A walk of less than 8 s cannot be examined.
- not tested, and said so: stopping on command and turning, if `act()` has no `forward` and `turn`. That is no problem in the verdict; until version 2 the missing stop was one.
- Instead its own stop is tested: 40 changed worlds until 2.5 s after it. Problem: of those that were up when it stopped, less than 90% stay up.
- Problem: `act()` takes `turn` and turns less than 2 degrees per second.

**The servos** can be another one in every joint (`--servos`), with a gear or belt behind them. A gear multiplies torque and divides speed by its ratio; 10% are lost in it unless the file says `efficiency`. The 10% are our estimate.

**Which parts of it touch each other** is taken from the file. Until version 2 every part that could touch anything could touch every other part, and rough boxes that their author had meant for the floor rubbed on each other: one
robot of 16 was told that its servos would overheat (49%; with the author's setting 23%).

**No weight, no exam.** A moving part without weight, or a file that weighs less than its servos, stops the exam (exit code 2). MuJoCo would take the shape for solid plastic; one robot went from 81 walking worlds to 2 that way.

**A URDF** is mended before MuJoCo reads it, and the output lists what was done. Five repairs can move a number: an inertia that no body can have (A + B < C) becomes the same around all axes, a part with a weight but without an inertia gets that of a box of its size, a joint without a range gets 86 degrees to
each side, and links without a weight that are fixed to others weigh nothing, where MuJoCo would weigh their shapes as solid plastic, and for a shape that MuJoCo cannot read it takes the `.stl` or `.obj` with the same name. So the robot weighs what the file adds up to.
- problem: a part of a leg or the trunk of which no shape can be read. It touches nothing here.

## 9a. The battery (`--power`)

The amps of the walk in the ideal world pull down the volts of the supply that was named (`under_load`, the same sum as in `limits`), once for a poor and once for a good copy of it. Every changed world then draws one supply between
the two, the same for all servos of that world, and each servo has the strength it has at those volts (`strength_at`), never more than the table says. Slower too: the back-EMF stays, so no-load speed falls with the volts.
It holds for the 100 worlds, stop and go, bumps, weak copies and extra weight. It does not hold for standing and getting up: these ask for few amps, and their 70% has a sagging battery in it.
Below half of its strength a servo counts as off, because the chip inside stops: the same rule, and the same judgement of ours, as in `limits`. In the 100 worlds all servos of a world with so weak a supply are off; the other tests count half of the strength there.
- Fails, whatever the walk does: everything that `limits` calls "do not connect this" (more than 1.2 times the volts that the servo may get, servo current through an Arduino or a breadboard, more amps than a lithium battery bears), a supply that gives up even if it is a good one of its kind,
  and one that leaves less than half of the strength even when it is good and full.
- Problem: up to 1.2 times the volt limit, or less than half of the strength with a poor and nearly empty one of this supply.
  For the volt limit a **good and full battery counts, while the robot stands still**: the same sum and the same sentence as in `limits` (3% over the limit are let pass, and a limit that we only guess gives no problem).
  A data sheet means operation with its volts, and standing is operation: a robot stands for minutes before and after every walk, its servos hold their load, and it asks for so few amps that a full battery hardly sags. For these amps the upper end of what we guess counts, so the
  alarm does not rest on the guess. What a full battery gives without any load is not judged below 1.2 times: that is the moment after plugging in, when no servo pulls, and a motor that does not pull does not get hot from it.
- No problem, but part of the verdict line: if the lower figure of the printed strength is under half, the line says "only with good, full cells" (or, for an adapter, "only if the supply gives what its label says").
- Nobody knows well what a servo draws just to turn, so a supply gives up, or leaves less than half, only if the lower end of the amps is too much for it as well; else it counts as weak, or the output says "perhaps".
- Nor does anybody know which copy he has: a converter sold as 3 A gives 1.2 to 2.7 A for long, a BEC 2.1 to 3 (measured boards, `power.json`). If a good one carries the walk and a cheap one does not, the worlds are drawn between the two, in those with a bad one the servos are off, and the problem says that
  it hangs on the converter and names one that is enough. The verdict line gets "only if the converter gives what its label says".
Not simulated: volts that fall in one hard moment, and a battery that gets empty.

## 10. What was not simulated as written

- **Parts drawn into each other** (files of others only). Whatever a viewer shows counts, also parts that touch nothing in the simulation: parts of different legs, or of a leg and the trunk, in the standing pose or along the walk.
  Problem: more than **3 mm**, the same judgement as below. Parts that meet at a joint are left out, and so are meshes, because MuJoCo measures them as if a cloth were pulled around them. None of the 16 robots of the log has any.

- **Overlapping parts.** Parts that overlap as drawn do not touch each other in the simulation, or no joint could bend. A guard drawn through a thigh would therefore
  never stop it. The exam measures how much deeper such parts go into each other while walking than they do in the drawing. Problem: more than **3 mm** deeper.
  That limit is a judgement, not a measurement: printed parts have a millimeter or two of clearance, and 3 mm of solid plastic is more than that.
- **Motors that only pull one way.** They are simulated equally strong both ways. If a file has some (one direction more than 1.5 times the other) and its motors are kept: problem.
- **Feet without grip.** The floor here gives every foot 0.5 to 1.2. If the file says that its feet outrank the floor and have less than 0.5, or no friction at all: problem.

## 11. Numbers in result.json

| key | meaning |
|---|---|
| `speed`, `distance_10s`, `fell`, `drift` | ideal world; `heading_off`: degrees turned after 10 s |
| `heading` | degrees turned by itself after 10 s in those of the 100 worlds in which it walked, positive to the left: `median`, and `low` to `high` for the middle 80%. Reported, never judged |
| `disturbed` | `worlds, walked, calm, fell, median_distance, worst_distance`. `calm`: still up when the nudge came |
| `load` | per joint: average torque / listed stall torque, the larger of the ideal world and the mean over the changed worlds |
| `length` | the longer of body length and height, m |
| `stop` | null if it cannot be told to stop, else `worlds, upright, again, creep` (m/s while standing), `turn_rate` (deg/s or null), `fell_when: walking, stopping, starting, turning` |
| `bumps` | `height, worlds, walked`; missing on terrain other than flat |
| `stand` | shares 0..1: `held_no_grip, held_grip, held_no_grip_weak, held_grip_weak`; `load` per joint; `rise`: null below 4 feet, else `from_floor` (did the trunk reach it), `from_height` (share of standing height), `slippery, grippy, slippery_weak, grippy_weak` |
| `copies` | `worlds, walked, hottest` (share of the copy's own stall torque), `works_down_to` (share of the listed torque that a servo has to lift on the bench, or null: all of it) |
| `must_lift` | the same as a weight, for each kind of servo: `servo, grams, arm` (cm), `volts, counted` (g, what the exam counted), `share, kg_cm`, and `tested` if somebody typed in what his own lifted. Empty if it does not walk |
| `spare_kg, spare_kg_more, spare_check` | `spare_check`: `walked, worlds` of the second test |
| only from `itwalks exam` | `robot, servos, exam_version` (3), `headline`, `replaced` (list of sentences), `needs` (`joint_angles, motion_sensor`), `not_tested` (list), `own_stop` (null, or `at` (s), `worlds, came, upright`) |
| `supply` | null without `--power`, else `text, read, volts` [low, high], `amps`, `strength` [low, high], `says`, `gives_up`, `warn`, `unsure`, `only` (what the verdict hangs on, or empty) |
| `knees` | share of the time, 0..1, that a leg which touches the floor does it with its knee, in the ideal world; null below 4 feet |
| `drawn_into` | files of others only: list of `parts`, `depth` (m), `standing` |
| `sinks_in` | null if nothing overlaps as drawn, else `parts` and `deeper` (m) |
| `walk_looks` | the ideal world: `lean` (`forward`: nose down, `left`; degrees on average against standing) and `lifts` per foot (m: nine tenths of the time its lowest point is lower). Named above 8 degrees and below 3 mm, never judged |
| `nearest` | from `walk` and `exam`: changes with which the body would hold, one of each kind: `change` (weight, leg, feet, pose, servo, supply, both), `was`, `to`, `short`, `says`, `args` (for the command line). Empty if body and battery are not the reason |
| `weighed` | only with `--weigh`: what the scale said, what the drawing has, in a sentence |
| `steering` | what the gait learned (`back`, `side`, `turn`, their speeds) and `rides`, `upright`: also from `exam` if it gets the `gait.json` of a gait that steers |
| `rated` | share of stall torque that the maker allows for long, null if he does not say |

`shove` is reported, never judged: one push in the ideal world, from eight sides at four moments of the step; the strongest that at least 29 of 32 survive.
`motors` gives every servo that passes a second exam in new worlds, because the first one already chose it.

Exit code of `itwalks exam`: 0 WALKS, 1 the other two, 2 bad input. `walk` keeps its own: 0 unless DOES NOT WALK.

## 12. First results

These are the gaits that the tool found before the search practised with the exam's faults (change 12), and three robots with controllers that another model wrote.
"judge" is a second script with the same faults, written apart from this exam and not in the repository. "Before" is the verdict of the exam in version 1 on the same gait.

| robot | before | now | all faults | judge | stop and go | bumps | load walking | standing | cheap copies | can carry, kg |
|---|---|---|---|---|---|---|---|---|---|---|
| built-in dog | WALKS | WALKS | 100/100 | 60/60 | 40/40 | 39/40 | 24% | 21% | 40/40 | 0.55 |
| built-in crab | WALKS | WALKS | 100/100 | 60/60 | 40/40 | 40/40 | 31% | 28% | 19/40 | 0.32 |
| built-in hexapod | WALKS | WALKS | 100/100 | 60/60 | 39/40 | 40/40 | 26% | 13% | 39/40 | 1.36 |
| built-in spider | WALKS | WALKS, WITH PROBLEMS | 100/100 | 60/60 | 40/40 | 40/40 | 30% | 41% | 40/40 | 0.21 |
| built-in lizard | WALKS | WALKS | 100/100 | 60/60 | 40/40 | 40/40 | 27% | 11% | 40/40 | 0.09 |
| built-in biped | WALKS | WALKS, WITH PROBLEMS | 86/100 | 31/60 | 30/40 | 3/40 | 28% | 14% | 14/40 | 0.00 |
| foreign-dog | (could not be tested) | WALKS, WITH PROBLEMS | 61/100 | 44/60 | 20/40 | 28/40 | 49% | 25% | 0/40 | 0.00 |
| foreign-spider | (could not be tested) | WALKS | 100/100 | 60/60 | 40/40 | 40/40 | 31% | 17% | 40/40 | 0.56 |
| foreign-biped | (could not be tested) | WALKS, WITH PROBLEMS | 88/100 | 58/60 | 39/40 | 38/40 | 18% | 7% | 14/40 | 0.00 |
| older dog | WALKS | WALKS, WITH PROBLEMS | 73/100 | 33/60 | 35/40 | 16/40 | 29% | 35% | 12/40 | 0.00 |
| older dog-s1 | WALKS | WALKS, WITH PROBLEMS | 78/100 | 42/60 | 33/40 | 16/40 | 25% | 35% | 10/40 | 0.00 |
| older dog-s2 | WALKS | WALKS, WITH PROBLEMS | 90/100 | 56/60 | 39/40 | 31/40 | 23% | 35% | 13/40 | 0.00 |
| older dog-sg90 | WALKS | WALKS, WITH PROBLEMS | 68/100 | 54/60 | 37/40 | 18/40 | 25% | 30% | 9/40 | 0.00 |
| older spider | WALKS | WALKS | 100/100 | 60/60 | 40/40 | 40/40 | 28% | 18% | 40/40 | 0.38 |
| older biped | WALKS | WALKS, WITH PROBLEMS | 73/100 | 39/60 | 1/40 | 6/40 | 27% | 8% | 31/40 | 0.00 |
| older biped-s1 | WALKS | WALKS, WITH PROBLEMS | 53/100 | 36/60 | 3/40 | 0/40 | 27% | 8% | 34/40 | 0.00 |
| older biped-mg | WALKS | WALKS, WITH PROBLEMS | 90/100 | 54/60 | 38/40 | 29/40 | 29% | 16% | 25/40 | 0.00 |

The built-in robots after change 12, seed 0, on the first try. They are sturdier, and slower:

| robot | now | speed, before | all faults | judge | stop and go | bumps | load walking | standing | cheap copies | can carry, kg |
|---|---|---|---|---|---|---|---|---|---|---|
| dog | WALKS | 0.22 m/s, 0.25 | 100/100 | 60/60 | 40/40 | 40/40 | 28% | 21% | 40/40 | 0.55 |
| crab | WALKS | 0.23 m/s, 0.23 | 100/100 | 60/60 | 40/40 | 40/40 | 33% | 28% | 25/40 | 0.32 |
| hexapod | WALKS | 0.43 m/s, 0.52 | 100/100 | 60/60 | 38/40 | 40/40 | 26% | 13% | 40/40 | 0.73 |
| spider | WALKS | 0.21 m/s, 0.22 | 100/100 | 60/60 | 40/40 | 40/40 | 31% | 25% | 40/40 | 0.36 |
| lizard | WALKS | 0.51 m/s, 0.62 | 100/100 | 60/60 | 40/40 | 40/40 | 32% | 11% | 40/40 | 0.00 |
| biped | WALKS | 0.13 m/s, 0.24 | 100/100 | 58/60 | 40/40 | 40/40 | 27% | 14% | 39/40 | 0.11 |

Because seeds 0 to 2 were seen while the search was changed, two fresh seeds per robot were run once with the finished search: 12 of 12 WALKS.

All seven "can carry" figures above zero in the first table that were tried in that script held there: 30 of 30 worlds each.
A dog drawn for MG996R but built with MG90S, same gait: DOES NOT WALK (6 of 100, servos at 92%, standing at 89%). A made-up frame on four legs splayed at 45 degrees, MG996R:

| weight | holds with grip | holds without grip | standing load |
|---|---|---|---|
| 2.6 kg | 100% | 100% | 73%: DOES NOT WALK by heat |
| 3.6 kg | 100% | 19% | 98% |
| 5.6 kg | 100% | 0% | 99% |

Where the two tests differ: the built-in biped keeps walking in 86% here and 52% in the second script. Part of it is that the second script always nudges at second 8, the same moment of the step (here the falls range from 8% to 28%
with that moment); the rest is not explained. Neither calls it clean. The script's own bump test lets the hexapod and the lizard fall in 30 of 30: they walk off the end of its 4 m of floor.

Not tested: bending parts, dragging cables, servos assembled a few degrees off, carpets, slopes (use --terrain), heat measured on a real servo.

Sources: STS3215 7.4 V sheet https://core-electronics.com.au/attachments/uploads/sts3215-smart-servo-datasheet-translated.pdf and 12 V https://www.robotshop.com (product listings); XL-320 https://emanual.robotis.com/docs/en/dxl/x/xl320/;
Pololu https://www.pololu.com/product/995/faqs; maxon A-max 16 catalogue page https://www.maxongroup.com; gear play https://applied-ee.github.io/embedded/docs/motor-control/servo-position-control/rc-servo-fundamentals/;
NeveRest report am-2964a (AndyMark). All but the Pololu and XL330 pages were read as search excerpts, not in full. MG996R torque and temperature: buyers' reviews, also from search excerpts.

## Log of changes

1. *Seen: two dogs (the built-in one and the foreign one).* Heat in the changed worlds is measured against the listed stall torque, not the weakened one. Reason: current follows torque;
   warm copper was counted twice (once in the heat table, once in the weaker servo). This was noticed because the foreign dog stood at 51%, just over the limit of 50%, and it
   does turn that DOES NOT WALK into WALKS, WITH PROBLEMS. The limits themselves were not touched.
2. *Same time.* The second walk of stop-and-go lasts 4 s instead of 3 and counts from its first second on: controllers that shift their weight before stepping need a second to start.
   No verdict changed by it.
3. *Same time.* `stand.rise.from_height` added: a robot that cannot fold far has an easier test, and the report has to say so. No threshold.
4. *Seen: the six built-in robots, the three foreign ones, and eight older gaits of the tool, all with the second script beside them.* Two faults added to every changed world: unknown servo stiffness and the
   round friction cone. Reason: both are things the search took for granted and no data sheet confirms. It was noticed because the second script, which varies them, let fragile gaits fall 10 to 25 points more
   often than this exam (dog 55% against 79%, biped 65% against 91%); tried one at a time on four gaits, these two mattered most, time step, contact hardness and torsional friction hardly at all.
   It makes the exam harder. No threshold was changed.
   (The first version of this change raised `impratio` alone and overshot: see 6.)
5. `robot.xml` files written by this tool could not be read back (names of the floor's texture and marks came twice); fixed in the import.
6. *Seen: as in 4, plus the results of 4.* The exam's floor is four times as stiff as MuJoCo's default (`solref` 0.01 instead of 0.02), also in the standing tests. Reason: with the round cone and `impratio` 5 the default
   soft floor lets a foot sink in and stick; the foreign dog's average load rose from 45% to 57%, and to 49% on the stiffer floor, where halving the time step changes nothing (50% of worlds both times).
   So the number at 57% was an artefact of a soft floor. This softens the exam a little compared with change 4.
7. *Same time.* 16 instead of 8 worlds per standing test: with 8, one unlucky world already broke the 90% rule.
8. *Seen: a review of version 0.1.0 by another model, with files made to fool the tool, and the six built-in robots.* Added: overlapping parts, one-way motors and feet without grip
   as problems (section 10). None of the built-in robots has overlapping parts, and three gaits examined before and after (dog, crab, biped) kept their verdicts.
9. *Same time.* The shove comes from eight fixed sides at four moments of the step instead of 32 random sides at one moment. The crab's figure fell from 0.8 to 0.4 m/s, so the old test flattered it.
   Nothing is judged by it.
10. *Same time.* The height of the trunk is measured at the trunk, not at the origin of the drawing. A dog whose origin lay on the floor used to count as fallen in the first moment.
11. *Seen: the six built-in robots, seeds 0 to 2.* `walk` takes the exam once, at the end. Before, it examined up to three gaits and reported the exam that had chosen the best one, which flattered it.
   Now gaits are compared in worlds of their own (40 flat and 24 bumpy ones with the same kinds of faults, drawn from another random stream), and those also decide whether to try again. No limit changed.
12. *Same time.* The search now practises with the faults of section 1: the stiff floor with round friction, soft and stiff servos, stops, a nudge, bumps. So the exam tests new draws of faults that the gait
   has practised with, not new kinds of faults. Still never practised: standing without grip, getting up, weak copies, extra weight, finer physics.
   The bumpy floor of the exam is another one than the floor it practises on. (For a few hours both were the same. 30 gaits learned then, tried on both: 2387 of 2400 walks held on the shared floor, 2391 on the new one.)
13. *Seen: measured holding currents of 60 PWM servos, friction fits of ten bus servo outputs, one hexapod with measured standing power, one hexapod that sank on four AA cells; none of them a robot of this exam.*
   Holding is not lifting, so the heat rule for standing was checked, and it stays. At half load PWM servos turn about 30% (15 to 50%) of their blocked power into heat while they hold, bus servos about 20% (8 to 35%); the rule counts
   25% (0.5 squared). Below half load it counts too little (at 36% load 13% instead of about 20%), but the simulated standing loads are 1.2 to 1.5 times those of plain statics, which makes up for most of it. No number of the exam changed.
   New, in `limits` and `quick_power` only: whether the robot gets up by itself, and standing amps of 0.3 to 1.0 (bus servos 0.15 to 0.7) x load share of the blocked amps. The upper end counts.
14. *Seen: measured holding of six DYNAMIXEL servos; no robot.* Holding is not lifting, and for these six somebody measured both: an AX-12A lifts 7.6 kg cm and holds 18.6, an XL430 lifts 9.7 and holds 14.3.
   In the tests of standing still they may now hold what was measured, but never more than their stall torque, because above that they switch off or burn. Getting up and walking still count with what a servo lifts, and heat
   is counted as before. This makes no verdict better: whatever such a servo holds beyond its lift is more than half of its stall torque, and that fails by heat. Only the reason changes: "too hot from standing" instead
   of "sinks", as it was for the hexapod on AX-18 whose servos burnt after five minutes (github.com/KurtE/Arduino_Phoenix_Parts/issues/11).
15. *Seen: the work logs and hand-ins of 16 robots that agents designed, and what an independent simulation said about them (one falls, one has little margin, 14 walk well).* Version 3. Any `act()` is taken as it is, with its own clock and its own
    stop (section 9); the battery (9a); one servo per joint, with a gear; the author's own contacts between parts; parts drawn into each other (10); no exam without weights. What was not tested is said and no longer counted as a problem.
    No limit was changed, and the built-in robots without `--power` get the same numbers as before (tried: dog8 with steering, hexapod, every key of result.json but the seconds).
    Of the 16 with their batteries, the one that falls gets 9 of 100 worlds and DOES NOT WALK (46 at full volts). The one with little margin gets 88 (97 at full volts) and is called fragile; over five other draws of the worlds it is 85 to 91,
    so it sits on the limit of 90 and luck decides which side it falls on. The 14 others get 92 to 100. Nine of these are clean, five have a problem: heat (3), getting up (1), bumps (1).
16. *Seen: what reviewers and seven agents ran into with 0.2 before it went out.* A battery that burns the servos had the best result (100 worlds, against 88 with the right one), and three NiMH cells passed as clean where five did not: section 9a now fails or
    marks both. One robot was praised with 42 of 100 worlds although this file says that below 50 it does not walk: now it fails. The battery also reaches the bumps, which it did not, against what section 9a said. Stairs count only if the robot gets to them.
    One change is kinder: servos that switch off only if they draw the upper end of what we guess now count at half of their strength, before they counted as off. With that the robot dog of the gallery went from 93 to 99 of 100 worlds.
    Without `--power` and on flat ground nothing changes except for robots between 50 calm and 50 walked worlds (tried: dog and lizard with seed 0, spider with seed 1, every key of the result but the seconds).
17. *Seen: 22 public URDF files of small legged robots, and one of them walking on its knees with WALKS and 100 of 100 worlds.* Its file has all joints at 0, and then the shins of this robot dog lie flat. New: the rule about knees
    (section 2) and `--stand`. Its two limits were set after seeing these numbers: in two walks of that dog on its knees the floor touched a knee 100% and 68% of the time; in two walks of the same dog with a standing pose, and in 20 walks
    of 18 other robots with four to eight feet, 0%. Tried afterwards on 441 recorded walks from 327 robot files with four or more feet, made by earlier versions: 430 at 0%, one at 7%, ten above the limit. Two of the ten are that dog. The
    other eight are robot dogs with servos too weak for them (8 and 12 servos, among them the built-in `spotmicro` with its MG996R): they stand on their feet and go down while they walk. In the pictures seven of the eight crawl on their knees, one
    touches the floor with a knee now and then. All eight had DOES NOT WALK or other problems already. The rule can only make a verdict worse. The browser does not have it yet: there a robot that goes down on its knees is not told so.
18. *Same time.* A URDF is mended before it is read (section 9). Physics and limits stay. Seven files that both versions can read were dropped and wobbled for 3 s in both: weight, height and feet are the same, and the trunk ends in the
    same place to four decimals in six; the seventh falls over in that test and ends 1 cm away. The cat and the turtle of the gallery get the same exam as before in every number.
19. *Seen: a review of 0.2.0 by another model, and the seven robots of the gallery with their batteries.* `limits` warned that the cola robot's full battery gives its servos 6.9 V where 6.6 are allowed, and the exam called the same battery fine: it looked only while the robot walks
    (6.77 V, and 3% are let pass). Now the exam asks what `limits` asks: a full battery, and the robot stands. Reason in section 9a. The rule is stricter. Of the seven robots one changes: the cola robot goes from WALKS to WALKS, WITH PROBLEMS, and that is what we publish.
    Four fresh alkaline cells stay without a problem under the turtle (6.4 V without load, 6.0 while it stands, and 6 are allowed); under a robot whose legs stand like posts and ask for next to nothing they are one.
20. *Same time, seen: these seven and 28 more robots that `walk` had taught.* The ladder of section 4. Until now all servos of a step had just that strength, for ten seconds of walking, and nothing else was asked. Taken as "a servo that lifts so much is enough" that was wrong:
    with a servo of just that strength the full exam said DOES NOT WALK for 7 of the 35 robots (the cat stood with its servos at 69%), and 6 more kept walking in fewer than 90 worlds. Now a step means what a servo lifts cold on the bench, and it has to stand and to feed on the
    battery too. With the new figure none of the 35 got DOES NOT WALK, and 3 kept walking in fewer than 90 worlds (84 to 87). One step lower 8 of them got DOES NOT WALK, so it is not much too careful either.
    `works_down_to` of older results is not comparable. No verdict depends on it. The new line "Needs servos that lift at least ..." does.
21. *Same time.* Reported and never judged: how far a robot turns by itself (`heading`), because the dinosaur turns 24 degrees in ten seconds and nothing said so; and "only with good, full cells" in the verdict line, because the turtle got a clean WALKS beside "40% of the strength".
    Section 3 now names the tests at a known share of stall that this repository had all the time, one of them worse than our calculation. The limits of 36% and 50% stay.
22. *Seen: seven robots that people built and that walk, with what feeds them (`real` in `power.json`), and the example of Regis Hsu's spider.* His parts list has a 3 A converter, he writes of "almost 3A in full loading condition", and it walks. The exam said DOES NOT WALK to it, 0 of 100 worlds, for "3 A step-down converter" and
    70 of 100 for "3 A BEC". Both words were read as meant: of a step-down board we count 40, 65 or 90% of the label (bad, middle, good; the middle of 3 A is 1.95), because a tested LM2596 board sold as 3 A gave 1.5 A for long and 2 for a short time, and of a BEC 70, 85 or 100%, our estimate. The mistake was that the middle copy alone decided:
    it gave up at 2.3 A, the lower end of what the walk asks for, and so all worlds were dead, those with a good converter too. The same rule said of four of the seven real robots, at the amps that trained walks ask for, that their supply gives up, while `limits` called the same supplies "tight". Now a supply fails for sure only if a good one gives up too (section 9a), and the other case is a problem. The spider gets
    WALKS, WITH PROBLEMS, only if the converter gives what its label says: 64 of 100 worlds with our walk and 64 with his own. The rule is kinder. A supply of which not even a good copy is enough still fails (the same spider on a 1 A board), and so does a small lithium battery that is asked for more than it bears: that is a warning of fire, and it stays, although
    Sesame walks with one.
    Tried on the seven robots of the gallery and the three examples with the supply that each names: no verdict changes. The example spider changes only if one gives it a 3 A converter. The built-in robots name no supply; of 132 pairs of a built-in robot and a common supply 22 are no longer a sure no at one or more of three levels of amps, and none became one.
23. *Same time.* Two changes of what is printed, none of a rule. The exam of a gait that steers now makes the 64 rides of section 5 too: `walk` made them, `exam` with the same `gait.json` did not, and its page had lost the warning that the robot may fall when the command changes. And page and verdict name the same metres, those of the ideal world, with the middle
    of the changed worlds beside them: with a battery the page used to show that one alone, so one robot had 1.54 m on its page and 1.35 m in its verdict. Of the ten robots one gets another list of problems: the Otto, 55 of 64 rides. Its verdict was and is WALKS, WITH PROBLEMS.
24. *Same time, seen: Bittle, the spider, an Otto and the seven robots of the gallery.* `walk_looks` is reported and never judged. In two walks with a trunk 13 degrees nose down, and in the spider's walk, whose hind feet rise 1 mm, nobody had said so. In a film of an Otto, whose feet never leave the floor, the real robot made a third to a sixth of the simulated way.
25. *Same time, seen: 16 bodies, each made too heavy for its servos.* A no now brings the nearest body that would hold (`nearest`): one change of each kind, the smallest that passes the tests of standing and getting up of section 2 without a remark, and with a reserve: the hottest servo takes at most **22%** while it stands. No verdict depends on it.
    The reserve comes from eight of these bodies, with quick searches (`--walks 2000`, seed 0). With 36%, where the heat rule begins, a first look gave 1 of 12 changes with WALKS, 8 WALKS, WITH PROBLEMS and 3 DOES NOT WALK, and a small dog barely moved after each of three changes: a servo that stands at 35% has nothing left for a leg that carries half of the robot.
    Then, one try each (`--once`), these changes got WALKS: 5 of 17 at 30%, 8 of 13 at 25%, 7 of 8 at 20%.
    The other eight bodies were kept for the check; only one of them, a spider with 8 servos, had been in the first look. There 14 of 14 changes with the reserve got WALKS. Where 22% is out of reach the tool offers what holds at 30% and says "at the edge": 3 of 10 WALKS, 6 WALKS, WITH PROBLEMS, 1 DOES NOT WALK (12 SG92R under a crab of 1.9 kg, which stood there and did not walk). All in all 17 of 24 clean and 23 of 24 walking.
    What it does not show: these are our bodies and one seed, 5 of the 14 were less weight and 9 a stronger servo, 8 of these with a new supply. Shorter legs with the full reserve did not come up in the second half (one at the edge: WALKS, WITH PROBLEMS), and legs or feet of less than 55% of the length are not offered, because in the first half a lizard and a small dog with such legs stood still.
