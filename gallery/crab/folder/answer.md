Your crab is designed and it walks, so far in simulation: six legs, raised claws, eyes on stalks, about 1 m in 10 seconds, sideways.

Open `robot.html` first: you can turn it, drive it and throw balls at it. `walk.mp4` is a video.

**Result: WALKS.** It stayed up in 100 of 100 test worlds with weak servos, loose gears and slippery floors.

- **Print:** the parts are in `print/`, no supports, about 125 g of plastic.
- **Buy:** about $70 before shipping, some prices estimated. That includes an AA charger ($16 with cells) and Bluetooth for your phone. List: `BUILD.md`.
- **Program:** `arduino/crab/crab.ino`. Send `w` or `s` to scuttle left or right.

Before you spend it all:

1. Buy five SG90 servos and test one. It must lift 280 g at 4 cm. Cheap copies vary a lot, and weak ones would overheat here.
2. Print `test_cradle.stl` and one `thigh.stl` and check that the servo and its plastic arm fit. I estimated the arm's size, so expect to adjust it.
3. Build one leg, then the rest. Wiring and steps are in `BUILD.md`.

Warnings:

- **It does not see the table edge.** It stops 5 seconds after your last command, about half a metre. Keep a hand there.
- **It cannot turn.** Turning takes six more servos, which breaks the budget. Pick it up to point it.

Nobody has built this crab yet, and I could not compile the program here. It is worth a prototype, not a promise.
