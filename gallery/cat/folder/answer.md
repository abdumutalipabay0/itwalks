Your cat walks in simulation: 0.69 m in ten seconds, and it kept walking in 100 of 100 worlds with weak servos and slippery floors. Open `robot.html` for the 3D page, or `walk.mp4`.

It is 20 cm long and weighs 0.36 kg. It goes forward and back. **It did not learn to turn or to step sideways**: with two servos per leg you have to set it straight by hand.

What you have:

- `print/`: nine STL files, already lying the right way, made to print without support
- `build.md`: what to buy (about 47 euros, my guess), printing, assembly
- `arduino/cat/cat.ino`: the program, driven by letters; `parts.md`: pins and wiring

Begin like this:

1. Test one MG90S with the bottle test in `parts.md`. If your servos are weak copies, it kept walking in only 31 of 40 worlds.
2. Print `TEST_FIRST.stl` (3 g) and try a servo and its arm in it. If it does not fit, correct the sizes in `parts.py`.
3. Build one leg.

Nobody has printed or built this cat yet. The size of the servo arms is an estimate: test the fit first. Worth a prototype, not a promise.
