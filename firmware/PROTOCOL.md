# How to talk to the robot

The board says and hears short JSON messages. They are the same over WiFi and over the USB cable, for a page, a Raspberry Pi and an agent. This file is everything that a page needs.

To build pages without a board: `node firmware/sim/serve.mjs firmware/sim/robot-dog.json` (with `--only 1,2` just those joints are built), or `Board` from [sim/board.js](sim/board.js) inside the page. It runs the real program (compiled for the browser) with a made-up robot: wires mixed up, servos the wrong way round, one horn a tooth off.

## The ways in

| | |
|---|---|
| WebSocket `ws://192.168.4.1/ws` | one message in each frame. The state comes by itself: at the start, whenever it changes, and once a second. Nothing heard for 3 s: the robot is gone |
| USB, 115200 baud | one message in each line, answers too. **Skip every line that does not begin with `{`**: the chip itself talks when it starts. The state comes by itself for 10 s after each JSON message, so send `{"do":"state"}` every 5 s |
| `GET /state` | the state |
| `POST /do` | one message as the body; its answer comes back |
| `GET /robot.json`, `PUT /robot.json` | the robot file. A refused one comes back with 422 and the answer as below |
| `GET /` | the page, out of the program itself: `firmware/pages/index.html` with its style, fonts and scripts in one file |

- Its WiFi is called `itwalks-ab2c`, with a password of its own; both are told over USB (`wifi`) and nowhere else. The page is `http://192.168.4.1`. Every name leads there, so that a phone opens it by itself after joining. There is no internet in this WiFi: a page must not load anything from elsewhere.
- In your own WiFi (`wifi` with `home`) it answers there as well, at the address that `wifi` tells and as `http://itwalks-ab2c.local`. Everybody in that WiFi can then drive it. Only who is in its own WiFi, or has it on the cable, can change its WiFi or make it `forget`.
- A page of another website cannot reach it: the board looks at `Origin` and `Host`. Programs that send no `Origin` are fine.
- A message has at most 2500 bytes.

## A message and its answer

```
-> {"id": 7, "do": "trim", "joint": 5, "by": 0.5}
<- {"re": 7, "ok": true, "trim": 1.5, "tooth": false}
<- {"re": 7, "ok": false, "code": "not_zero", "say": "It does not stand in its zero pose."}
```

`id` is any number and comes back as `re`. `say` is a sentence for people, ready to show; `code` is for the program. The sentences name four buttons: **Stand**, **Stop**, **Servos off**, **Again**, so call yours the same. No answer after 2 s over USB: send it again.

People can type words instead, one a line: `stand`, `rest`, `stop`, `off`, `walk 5` (seconds), `back 5`, `left 5`, `right 5`, `stepleft`, `stepright`, `state`, `hello`, `help`; `hold` and `step` for a robot that is not whole; `try 3` for one servo on plug 3. They get `ok` or a sentence.

## The state

```json
{"event":"state", "n":44, "state":"standing", "need":"", "robot":"dog", "file":3790811895, "servos":"pca9685", "stops":2,
 "volts":11.8, "battery":"ok", "why":{"code":"","say":""}, "can":{"back":0.7,"side":0,"turn":1,"speed":true,"lie":true}, "stick":[1,0,0]}
```

| Key | |
|---|---|
| `state` | see below |
| `need` | what is missing before it can stand, and so which page to show: `robot` (no robot file), `board` (nothing found that moves servos; with `servos` `pca9685`: one of two servo boards does not answer), `wires`, `zero`, or `""` |
| `robot`, `file` | its name, and the CRC-32 of its file as a number. Another number: load `robot.json` again |
| `servos` | what moves them: `pca9685` (servo board), `pins` (straight on the chip), `bus`, `""` |
| `stops` | how often Stop was pressed. Goes back with every `drive` |
| `volts`, `battery` | `null` and `""` if no wire measures it; else `ok`, `warn` (a few minutes left), `low`. `null` and `out`: the wire is there and the battery is not, so the board hangs on USB |
| `why` | what happened last, if it is worth a sentence. Show `say` while it is not empty |
| `can` | what this body learned. `back`, `side`, `turn`: 0 = not at all, hide those buttons. `speed` false: only full speed. `lie` false: two legs, somebody has to hold it when it lets go |
| `stick` | while standing or walking: what it obeys right now, forward, side, turn |
| `built` | only while the robot is not whole: the joints that are there. Such a robot has no Stand and no stick: see 6 |
| `find`, `zero`, `air`, `try` | while finding the wires, while setting the zero, while a part of it moves in the air, while one servo is tried |

| `state` | Servos | |
|---|---|---|
| `new` | off | no robot file yet |
| `setup` | off | knows its body. `need` says what comes next |
| `finding` | one moves | asks what moved |
| `zero` | hold | stands in its zero pose, on its stand |
| `middle` | hold | every plug in the middle, to put the horns on |
| `ready` | off | all is set up. Waits for `stand`; with `built` for `step` or `hold` |
| `rising` | hold | switches the servos on one after the other, then stands up slowly: 3 to 9 s |
| `standing` | hold | after `rest_after` seconds without a command it lies down: standing heats the servos |
| `walking` | hold | |
| `resting` | hold | lies down, then `ready` |
| `holding` | hold | not whole: the joints that are there hold still, as if it stood |
| `stepping` | hold | not whole: they walk in the air |
| `trying` | one moves | one servo alone |
| `stopped` | off | somebody pressed Stop or Servos off, or something went wrong: `why`. `stand` goes on. **One exception:** with `why.code` `servo_board_lost` and `need` `board` the servo board does not hear anything, so it goes on with the pulses that it had, and the legs may still push. Say first: pull the battery plug |
| `low` | off | the battery is empty. Goes on by itself when it is charged |

After the power comes on nothing moves until somebody asks for it (`set` with `wake` changes that).

**The battery is out and USB is in:** if a wire measures the battery, no servo gets a pulse then. Whatever was on lets go within half a second, `why.code` `battery_out`, and everything that moves servos is refused with the same code until the battery is back. Else all servos would jump in the moment in which somebody plugs it in. A board without that wire cannot know it.

## From new to walking

### 1. The robot file

`put`, then the parts in their order, each at most `part` letters long (`hello` says how many: 1024). The files that itwalks writes hold plain ASCII, so a letter is a byte.

```
-> {"id":1, "do":"put", "size":9962, "crc":"e1f3a077"}       size in bytes; crc: CRC-32 of the whole file as 8 hex digits, may be left out
-> {"id":2, "do":"part", "at":0, "text":"{\"itwalks\": 1, ..."}
<- {"re":2, "ok":true, "got":1024}
...
<- {"re":11, "ok":true, "got":9962, "robot":"dog"}
```

A file that does not work changes nothing. A new walk for the same body keeps wires and zero. Another body starts with `need: "wires"`.

### 2. The horns (only while it is being built)

`middle`: every plug goes to the middle, one after the other, whatever hangs where. Now the horns go on, as the robot stands in its zero pose. `off` ends it. Works without a robot file too.

### 3. Which servo is where: `find`

The robot is on its stand, legs in the air. It takes one plug after the other: that servo goes to its middle and then moves a little, always the same way out and back, every 2.6 s, until somebody answers.

```
"find": {"asks":"moved", "plug":3, "done":2, "of":12, "turn":12, "left":[0,1,4,5,6,7,8,9,10,11]}
```

| `asks` | The page shows | Answers |
|---|---|---|
| `moved` | the robot, "What moved?", then the two ways it can have gone | `moved`, `nothing`, `two`, `undo` |
| `two` | `find.say` | `again`, when that is put right |
| `missing` | `find.say`: who never moved (`left`) | `again`: all free plugs once more; `enough`: the rest is not built yet |
| `again` | "Still there?" After a minute without an answer the servo lets go | `again` |

- `{"do":"moved","joint":4,"way":1}`: joint 4 (its number, or its name) moved. `way` is 1 if it went the way of `plus` in the robot file, -1 for `minus`. The next plug comes by itself. To draw the two ways: turn the joint to `zero + turn` and to `zero - turn`.
- `{"do":"nothing"}`: nothing moved, the plug is empty.
- `{"do":"two"}`: two joints moved at once, so two servos hang on one plug.
- `joint_taken`: this joint was tapped before. Ask which of the two it was. This one: the same message with `"instead":true`; its first plug then comes round once more. The other one: tap the right joint.
- `undo`: one step back.
- `enough`: no need to go through all plugs when only a part of the robot is built. It takes at least one joint that was found.

When all are found: `need: "zero"`. The robot saves by itself after every step, here and below. `find` again looks for all of them anew, if somebody plugged them in otherwise; ways and zero stay.

### 4. The zero: `zero`

All joints go to `zero` of the robot file, one after the other. `zero.there` is true when they are there.

```
"zero": {"there":true, "show":null, "deg":0, "asks":[0,1,2,...], "trim":[0,2.5,...], "tooth":[5], "short":[]}
```

`asks`: whose zero is looked at now. Those that have none yet; if all have one, all.

Fingers are near, so whatever is asked for here goes slowly, 40 degrees a second.

1. **Leg by leg** (`legs` in the file): draw it in the zero pose. `{"do":"trim","joint":5,"by":0.5}` until the real one matches, in degrees of the servo; `to` instead of `by` sets it. Above 0 the leg goes the way of `plus` in the file, whichever way its servo sits.
2. **Does each go the right way?** A wrong arrow tapped in step 3 shows nowhere else before the robot gets up. `{"do":"show","deg":[0,9,0,0,9,0,...]}`, one number for each joint, turns them so far off their zero, all at once: let one kind of joint swing in all legs, a few degrees to both sides, and draw the same. Who goes against the others: `{"do":"flip","joint":4}`. At the end `{"do":"show","deg":0}`.
3. **How far do the servos turn?** Ask only if the file has `servo.travels`: strong servos are sold with 180 and with 270 degrees under one name. `{"do":"show"}` turns the joint with the most room and answers `{"joint":1,"deg":40}`. Draw it at `zero + deg`, and at `zero + deg * 270 / 180`: which one is it? For the second: `{"do":"travel","deg":270}`, for the first 180, so that nobody asks again. Then `{"do":"show","deg":0}`. The legs stay where they were put. Not before 1: a horn that sits a tooth off makes the one look like the other.
4. **A tooth off:** joints in `zero.tooth` needed more than half a tooth, so the horn sits wrong. Mostly that does no harm. Only those in `zero.short` cannot do all that the walk needs any more: `{"do":"tooth","joint":5}` turns the leg by one tooth. Now: screw out, horn off, and on again so that the leg matches the picture. Then trim it once more.
5. `{"do":"done"}`: all servos let go, and it is `ready`.

### 5. Drive

`{"do":"stand"}`, wait for `standing`. While a finger holds the stick, 4 times a second or more:

```
-> {"do":"drive", "forward":0.6, "side":0, "turn":-0.2, "stops":2}
```

- `forward` 1 to -1 (back), `side` 1 (left) to -1, `turn` 1 (left) to -1. Left out: 0. All 0: it stands still.
- `stops` is the number from the state **at the moment the finger went down**, and stays the same as long as it is down. If somebody presses Stop meanwhile, the answer is `stopped`: a new press is needed. Without `stops` the messages have to pause for a second after a Stop.
- Finger up: `{"do":"stop"}`. No message for a second (the phone is gone, the page is asleep): it stands still by itself, `why.code` is `silence`, and a new press is needed.
- For a program: `{"do":"drive","forward":1,"for":3}` walks three seconds, up to 60.
- `stop`: it stands still. If it was getting up, lying down or being set up, all servos let go. `off`: all servos let go, always and at once. Both answer `servo_board_lost` instead of `ok` while the servo board does not hear them.
- `rest`: it lies down slowly and lets go. Two legs (`can.lie` false) cannot lie down: they stand still for 5 s more, for somebody to hold them, and let go.

A Raspberry Pi or an agent, in Python:

```python
import json, urllib.request
def robot(**m): return json.load(urllib.request.urlopen("http://192.168.4.1/do", json.dumps(m).encode()))
robot(do="stand"); ...; robot(do="drive", forward=1, **{"for": 3})
```

### 6. Not whole yet: one leg first

Two servos are enough to begin: hip and knee of one leg, clamped to a table by the part that carries it, the foot in the air. `find` as above, then `enough`. From here on `built` in the state names the joints that are there, and everything goes on with them: zero, travel, the walk.

- `{"do":"step"}`: they walk in the air. Eight seconds at a quarter of the speed, then faster, after twelve at full speed. After 3 minutes it lets go. It goes on without the phone: somebody may be filming with it.
- `{"do":"hold"}`: they hold still, as if the robot stood. Time to push a kitchen scale up against the foot, or to hang a load on it for 20 minutes. After 30 minutes it lets go; `hold` again begins another 30.
- `stop`, `off`: loose, at once. Whatever hangs on the leg comes down.
- More is built: `find` again. It keeps what it found and asks only the plugs that are free. Then `enough` once more, or nothing if that was the last one; and `zero`, where `zero.asks` names only the new ones. With the last one `built` goes away, and it stands up and drives like any other.
- `stand` and `drive` are refused with `not_whole` until then, whoever asks, also over USB and with `wake`. `hold` and `step` are refused with `whole` after that.

```
"built": [1,2], "air": {"there":true, "for":12, "left":1788}       there: all of them are switched on. Seconds since then, and until it lets go
```

The first servo jumps when it gets its first pulse, the others 0.2 s after each other: hands away.

### 7. One servo alone: `try`

Before anybody buys twelve. It needs no robot file. `{"do":"try","plug":7}`: the servo on plug 7 goes to its middle, then 30 degrees out and back, always the same way, every 4 s, slowly enough for a bottle on a stick. Another number: that one now. Without `plug`: the next one that is free. `stop` ends it, or 10 minutes. A plug on which a joint of the robot hangs is refused: `plug_taken`.

```
"try": {"plug":7, "deg":30}
```

**180 or 270 degrees?** They are sold under the same names, and a pulse that means 30 degrees turns the longer one by 45. Put a stick on the horn, 15 cm from the shaft to its end, and measure from one end of the swing to the other, in a straight line:

| The end moves | The servo turns |
|---|---|
| about 8 cm | 180 degrees |
| about 11.5 cm | 270 degrees |

While it looks for the wires (`find`) a servo swings only 6 to 12 degrees, that of the dog 12: 3 cm against 4.5. That is enough to see which one moves, and too little to tell the two apart.

## All messages

| `do` | With | Answers with, or does |
|---|---|---|
| `hello` | | `itwalks` (version), `protocol` (1), `chip`, `wifi` (its name), `room` (free memory, bytes), `part`, `servos` {`kind`, `data`, `clock`, `swapped`, `plugs`}, `state`. `swapped`: the two wires of the servo board are the wrong way round, which does not matter. After opening the port send it every half second until an answer comes: many boards start again when a port is opened |
| `state` | | the same |
| `watch` | `hz` 0 to 25 | from now on, for this listener: `{"event":"pose","deg":[...]}`, where each joint is told to be, `null` = loose or not there; while finding and trying also `swing`, degrees of the servo |
| `setup` | | `setup`: `plug` (-1: not found), `way`, `trim`, `travel` of each joint, `set`: 1 if its zero is set; `enough`: the rest is not built yet. For a report |
| `put`, `part` | see 1 | |
| `board` | nothing, or `servos` (`pca9685`, `pins`, `bus`, `any`), `data`, `clock` | looks for the servos again. It finds a servo board on any free pins by itself, the two wires in any order, and keeps looking every 2 s (bus servos: 5 s). Ask only when `need` stays `board`: "Do the servos hang on a servo board, or straight on the ESP32?" |
| `middle` | | see 2. Every plug: a leg that is finished and still plugged in jumps too |
| `find`, `moved`, `nothing`, `two`, `again`, `undo` | see 3; `find` with `fresh`: true forgets what was found so far | |
| `zero`, `show`, `travel`, `trim`, `tooth`, `flip`, `done` | see 4 | |
| `stand`, `drive`, `stop`, `rest`, `off` | see 5 | |
| `enough`, `step`, `hold` | see 6 | |
| `try` | `plug`, see 7 | `plug`, `deg` |
| `wifi` | nothing; or `name` and `password` (8 letters or more); or `home` and `home_password`, `home` `""` to leave | `name`, `password` (only over USB), `page`, `home`, `home_page` (`""` until it has joined). The WiFi starts again after a change |
| `set` | `wake` (stand up by itself when it gets power; not if the power went away the last time while it got up), `rest_after` (seconds without a command until it lies down; 0 = never, -1 = as the robot file has it), `battery` {`pin`, `low`, `divider`; `pin` -1: nothing measures it} | the same keys |
| `id` | `to`, 1 to 40 | bus servos: the only one on the bus gets this number. New ones all have number 1, so they go on one after the other |
| `restart` | | starts again, like pulling the plug |
| `forget` | | everything, as on the day it was flashed. Its WiFi gets a new name and password too |

## Codes

| `code` | When |
|---|---|
| `bad_message` | no JSON, or something in it is missing |
| `unknown` | no such `do` |
| `no_robot` | there is no robot file yet |
| `no_put` | a `part` without a `put` |
| `bad_part` | a part is missing. `at`: from where to go on |
| `bad_file` | the file is broken, or this program cannot move that robot |
| `too_big` | the file has more than 400 000 letters |
| `storage` | the board could not save |
| `servos_on` | first `off` |
| `no_servo_board` | no servo board answers, or only one of the two that were there |
| `no_bus_servo` | no servo answers on the bus |
| `not_alone` | `id` with more than one servo on the bus |
| `no_pins` | fewer plugs than servos |
| `wires_first` | the wires are not found yet |
| `zero_first` | the zero is not set yet |
| `not_finding` | only while finding the wires |
| `which_way` | `moved` without a `way` |
| `bad_joint` | no such joint |
| `joint_taken` | this joint was tapped before |
| `nothing_to_undo` | there is no step back |
| `missing` | all plugs are through, and joints are left |
| `not_zero` | only in the zero pose |
| `trim_end` | more than 30 degrees |
| `not_standing` | first `stand` |
| `rising` | it is getting up |
| `cannot` | it did not learn that way |
| `not_whole` | it is not whole yet, so it does not stand up and does not drive |
| `whole` | `hold` and `step` are for a robot that is not whole. This one stands: `stand` |
| `no_plug` | no such plug, or none is free |
| `plug_taken` | something of the robot hangs on this plug |
| `stopped` | Stop was pressed since the finger went down |
| `too_far` | over your WiFi: `wifi` with something new, and `forget`, go only in its own WiFi or over the cable |
| `short_password` | fewer than 8 letters |
| `wires_found` | in `why`: every servo is found |
| `stop` | in `why`: Stop let go of all servos |
| `off` | in `why`: Servos off |
| `rest` | in `why`: it was told to lie down |
| `idle` | in `why`: nobody was there, or its time in the air is over |
| `silence` | in `why`: the remote went quiet |
| `battery_low` | the battery is empty. If it is another one than the file says: `set` with `battery` {`low`} |
| `battery_out` | the battery is not plugged in, see above. In `why`: it was pulled out while servos were on |
| `power_dip` | in `why`: the servo board lost its power for a moment. The supply is too weak, or the battery empty |
| `brownout` | in `why`: the same for the ESP32 |
| `servo_board_lost` | a wire of the servo board came off while servos were on. They may still push until the battery plug is pulled, or until the wire touches again: then they all let go at once, and `say` tells it |
| `crash` | in `why`: the program started again by itself. Please tell us |
| `radio_off` | in `why`: the board started again three times when its WiFi came on, so it leaves it off this time and answers only over USB. Nearly always a weak cable or supply |
| `hot` | in `why`: a bus servo has 70 degrees |
| `no_sensor` | in `why`: the motion sensor does not answer |
| `sensor_lost` | in `why`: it did, and does not any more |
| `hold_still` | in `why`: it measures how it stands |
| `fell` | in `why`: it fell, and let go |

## The robot file

`walk` and `sketch` write `robot-NAME.json`; `robot_file` in `skills/itwalks/scripts/itwalks_core/robot_file.py` makes it. Angles are degrees, lengths millimetres. x is the front of the drawing, y its left, z up.

| Key | |
|---|---|
| `itwalks` | 1, the form of this file. A board refuses a higher one |
| `name`, `body` | `body` stands for joints, zero and servos: wires and trims belong to it |
| `servo` | `name`, `bus` (`pwm`, `feetech`), `board` (what itwalks proposes; the board takes what it finds), `teeth` of the shaft, `travels`: how far such servos may turn, if that has to be asked; `jig`: its horns go on with a printed jig, says the page |
| `battery` | `name`, `low` and `full` in volts, `divider`: battery volts for each volt at the pin. `guess`: nobody named one, so the board counts the lithium cells itself, by the volts |
| `sensor`, `lies` | needs a motion sensor (MPU6050); can lie down by itself |
| `rest_after` | after so many seconds without a command it lies down. Not there: 180. `set` goes before it. A drawing says it with `<custom><numeric name="rest_after" data="60"/></custom>` in `robot.xml` |
| `joints` | in the order in which they are numbered: `name`, `says` ("front left knee"; a drawing gives its own word with `<custom><text name="FL_roll" data="front left roll"/></custom>`), `zero`, `stand`, `rest`, `low`, `high`, `plus` and `minus`: where the foot goes ("the foot goes back"). If it is not the usual: `ratio` (turns of the servo for one of the joint), `middle`, `least`, `most` (us), `travel`. If the robot is wired already: `plug`, `way`, `trim` |
| `legs` | `name` ("front left") and its `joints`, from the trunk to the foot. Joints in no leg (neck, tail) are missing here |
| `walk` | `freq` steps a second, `waves`: offset, sine, cosine and both of the double angle, for walking forward and for what the stick adds; `back`, `side`, `turn`; `feel`: what the sensor adds |
| `picture` | how to draw it |

### The picture

`links`, each on an earlier one: `on` (-1: the trunk). The trunk stands at height `high`, turned by `up`. Every other link sits at `at`, turned by `turned`, in the frame of the link it is on. Then its `turns`, one after the other:

```js
// q: degrees of every joint. Quaternions are [w, x, y, z]. M = matrix of a link
for (const l of links) {
  M[i] = l.on < 0 ? T([0, 0, high]) * R(up) : M[l.on] * T(l.at) * R(l.turned);
  for (const t of l.turns) {
    const a = (t.start || 0) + (t.share ?? 1) * (t.joint === undefined ? 0 : q[t.joint]) - (t.drawn || 0);
    M[i] = M[i] * T(t.at) * R(axis t.axis, angle a) * T(-t.at);
  }
}
```

`shapes` in the frame of their link, at `at`, turned by `turned`, with a `color`: `ball` (radius), `box` (half its three sizes), `capsule` and `cylinder` (radius, half its length along z; the caps come on top), `ellipsoid` (three radii), `mesh` (number in `meshes`). A mesh: `points`, base64 of 16-bit integers, x y z x y z, times `unit`; `faces`, base64 of unsigned 16-bit integers, three corners each. `front`: the angle of the front against x. `walk` puts parts with many corners into fewer, so that the file stays small.

## Flashing

`web/flash.html` does all of it: it looks whether the program is there already, writes it if not, loads the robot, and shows the WiFi as a code for the phone. What follows is for other pages.

`firmware/build.py` and every release leave a folder with `manifest.json` in the form of ESP Web Tools: for each chip (`ESP32`, `ESP32-S3`, `ESP32-S2`, `ESP32-C3`) four parts with their places. esptool-js writes them as they are; do **not** erase the flash, or wires and zero are gone. The files have to lie on the same website as the page: a browser may not load them from a release of GitHub. `python firmware/build.py site` puts them into `web/flash/firmware/`.

- When you open the port, set DTR and RTS together: neither EN nor BOOT is pulled then, and a chip with a USB of its own knows that somebody listens.
- After flashing: reset, open the port again, `hello` until it answers. A chip with a USB of its own goes away for a moment and may come back as another port. An ESP32-S2 has only its own USB: press its reset button after flashing, and choose the port again.
- Is `hello` answered before anything is flashed, itwalks is on it already: compare `itwalks` with `version` in the manifest.
- A board on a weak cable starts again when its WiFi comes on. `no_put` in the middle of a file means that: begin again with `put`.
- After the last `part` the board reads the whole file before it answers. Give it 15 s.
