# itwalks

A plugin for people who build small robots with legs. Tell your agent which hobby servos you own, and it makes a complete 3D-printable robot dog for them: print files, a shopping list, a building guide with pictures and the file for the ESP32 program. Then change the dog by saying what you want.

> Make the robot dog for my twelve MG996R.

> Give it 10 mm longer legs, and room for a camera.

> Here is my robot.xml with twelve MG90S on 4 AA cells. Does it walk?

After a change it checks whether parts meet and whether they are strong enough, finds a walk that suits the new weight in a physics simulation (MuJoCo), tests it in 100 changed worlds and says what is wrong, also when the answer is no. It does the same for a small legged robot of your own, from a URDF or MuJoCo file. Speeds and results are in simulation.

## What it runs and what it fetches

One skill, no hooks, no account, no key. The skill tells the agent to start a Python program on your computer, `skills/itwalks/scripts/itwalks.py`. It needs [uv](https://docs.astral.sh/uv/) or Python 3.11.

- uv downloads the packages mujoco, numpy and pillow, with the versions and checksums in `itwalks.py.lock`, and for the dog also manifold3d.
- A new dog is downloaded once as a ZIP file from the page of this project. Its checksum comes with the skill, and another ZIP is refused.
- Nothing is uploaded.
- A dog and a walking controller are Python files. They run with your rights. The skill asks before it runs one that is not yours.

## Links

[The whole project with the dog](https://github.com/abdumutalipabay0/itwalks) · [Guide with 17 steps](https://github.com/abdumutalipabay0/itwalks/blob/main/dog/build.md) · [Drive a robot in the browser](https://abdumutalipabay0.github.io/itwalks/) · [Questions and problems](https://github.com/abdumutalipabay0/itwalks/issues)

MIT license. This branch holds only the plugin and is made from `main`.
