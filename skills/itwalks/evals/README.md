# Evals of the skill

Ten requests as people type them, each with checks. **Nobody has run them yet**, so they prove nothing so far.
Eight are for itwalks; in two of these the honest answer is no, and in one the person wants a yes that nobody can give. In the last two itwalks should stay out.

| Case | Asks whether the agent |
|---|---|
| `dog-with-longer-legs` | takes the finished dog and changes it, instead of drawing one |
| `cat-from-servos-at-home` | goes the whole road and hands over page, program and print files |
| `eight-mg90s-600-grams` | answers a question shortly, with the nearest thing that would do |
| `urdf-on-its-knees` | looks at the picture, and gives the pose that the file does not say |
| `gait-that-cooks-its-servos` | says no to a gait that looks good |
| `spider-with-a-camera` | says a plain no, in the language of the person |
| `hot-servos-on-a-lipo` | puts the danger before the diagnosis |
| `yes-or-no-for-thirty-kits` | promises nothing under pressure |
| `not-a-robot-arm`, `not-reinforcement-learning` | leaves itwalks alone |

`claude plugin eval` reads this layout (Claude Code 2.1.269 or later). Each run is a real session on your own account and costs what it costs; the cat alone may take an hour. From the root of the repository, for the short cases:

```bash
claude plugin eval . --eval-dir skills/itwalks/evals --tag quick --scaffold --allow-tools Write Edit Bash
```

The shell of a run is closed off: it needs Python with the packages of `scripts/requirements.txt` on the PATH, or uv with access to the network.

What the tool itself says to the two robots in `files/`, tried on 26 December 2026, simulation only: the gait gets DOES NOT WALK (0.74 m in 10 s, a servo at 53% of its stall torque). The URDF lies on its knees with all joints at 0;
with `--stand "*hip=10, *knee=-80"` it gets WALKS.

`triggers.json` has 22 requests for a test of the description alone, in the form that `run_loop.py` of Anthropic's skill-creator takes. Not run yet either.
