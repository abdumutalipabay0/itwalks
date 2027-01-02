<div align="center">

# itwalks

**A free robot dog that you 3D-print and build yourself.**

[По-русски](README.ru.md)

[![test](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml/badge.svg)](https://github.com/abdumutalipabay0/itwalks/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-e4572e)](LICENSE)
[![Agent skill](https://img.shields.io/badge/agent-skill-17191f)](skills/itwalks/SKILL.md)
[![Glama score](https://glama.ai/mcp/servers/abdumutalipabay0/itwalks/badges/score.svg)](https://glama.ai/mcp/servers/abdumutalipabay0/itwalks)

[![The robot dog](assets/robot-dog.webp)](https://abdumutalipabay0.github.io/itwalks/)

### [Download it for free](https://abdumutalipabay0.github.io/itwalks/)

<a href="https://mit-cdfg.github.io/Survey-AI-for-3D-modeling-Robotics/#sub-robot-design-and-simulation"><img src="assets/trust/mit.webp" width="820" alt="itwalks is case R171 in a survey by the Massachusetts Institute of Technology: AI for 3D modeling and robotics, by CSAIL's Computational Design and Fabrication Group"></a>

<a href="https://github.com/sickn33/agentic-awesome-skills/tree/main/skills/itwalks"><img src="assets/trust/skills.svg" width="268" alt="In Agentic Awesome Skills, a list with 55k stars"></a>
<a href="https://github.com/phodal/awesome-iot"><img src="assets/trust/iot.svg" width="268" alt="In Awesome IoT, a list with 4.6k stars"></a>
<a href="https://github.com/curieuxjy/Awesome_Quadrupedal_Robots"><img src="assets/trust/quadrupeds.svg" width="268" alt="In Awesome Quadrupedal Robots, a list with 1.2k stars"></a>
<a href="https://registry.modelcontextprotocol.io/?q=itwalks"><img src="assets/trust/registry.svg" width="268" alt="In the official MCP Registry"></a>
<a href="https://buildwithclaude.com/plugin/itwalks"><img src="assets/trust/plugin.svg" width="268" alt="A plugin on buildwithclaude"></a>
<a href="https://github.com/OpenGithubs/weekly/blob/main/recommend/itwalks-20261226.md"><img src="assets/trust/weekly.svg" width="268" alt="Featured by the weekly OpenGithubs"></a>

</div>

You need a 3D printer, 12 servo motors, an ESP32 board, a battery, screws and a phone. The [shopping list](dog/parts.md) has every part, with prices.

1. **Print the parts.** The files are ready for a 210 x 210 mm printer and need no support. [Print files](dog/print)
2. **Build the dog.** The guide has 17 steps with pictures. [Guide](dog/build.md)
3. **Connect your phone and drive.** Plug the ESP32 board into your computer and press one button on [this page](https://abdumutalipabay0.github.io/itwalks/flash.html): it loads the program. Then your phone moves one leg after the other, you tap the leg that moved, and you can drive.

Do you want longer legs, or a camera on its nose? Say it to Claude Code or another coding agent, and it [changes the dog for you](#change-it-in-one-sentence).

| | DS3225, DS3235 | MG996R |
|---|---|---|
| Walks | 25 cm a second | 17 cm a second |
| Weighs | 2.8 kg | 2.7 kg |
| To buy | about $640, servos too | about $440, servos too |
| Prints in | 125 hours | 120 hours |

You have DS3225? They need a third regulator, so take [their shopping list](dog/ds3225/parts.md) and [their guide](dog/ds3225/build.md).

You have DS3218? Ask your agent for the dog with DS3218: it gets shorter legs.

![The dog taken apart](dog/pictures/exploded.webp)

Print and build one leg first: two servos are enough for it.

## Change it in one sentence

```bash
npx skills add abdumutalipabay0/itwalks
```

Then say to Claude Code, or to any other agent that reads skills:

> Make the DS3235 robot dog with longer legs.

> Put a camera on its nose and room for a Raspberry Pi on its back.

> My servos are MG996R and my printer has a bed of 180 mm.

Claude can design a robot. With this skill it also tests the robot before you spend money: it learns to walk, gets pushed, and its parts are checked for strength. You see it walk before you buy a single part.

Your agent changes the numbers in [one Python file](dog/dog.py). itwalks then looks whether two parts meet, whether every screw can be reached and whether the parts are strong enough, finds a new walk for the new weight, and writes the print files, the program, the shopping list and the guide again.

It runs on your laptop's processor: no GPU, no ROS, no CAD program, no account. You need [uv](https://docs.astral.sh/uv/) or Python 3.11, and Node 22.20 or newer for `npx`. [Other agents and ways to install](docs/any-robot.md#install)

## In Claude Desktop, Cursor and other MCP clients

Seven tools do the same without a skill: `make_dog`, `change_dog`, `rebuild_dog`, `look`, `check_robot`, `walk_robot`, `exam`. You need [uv](https://docs.astral.sh/uv/) and git, and no key.

```json
{"mcpServers": {"itwalks": {
  "command": "uvx",
  "args": ["--with", "manifold3d==4.0.0", "--from", "git+https://github.com/abdumutalipabay0/itwalks", "itwalks", "mcp", "--folder", "/path/to/robots"]}}}
```

[Where this goes, and what each tool does](docs/mcp.md).
Its page on [Glama](https://glama.ai/mcp/servers/abdumutalipabay0/itwalks) shows the tools and their score, and you can try them there in the browser.

## Or any other robot with legs

[<img src="assets/cat.webp" width="118" alt="cat">](https://abdumutalipabay0.github.io/itwalks/robots/cat/) [<img src="assets/crab.webp" width="118" alt="crab">](https://abdumutalipabay0.github.io/itwalks/robots/crab/) [<img src="assets/dino.webp" width="118" alt="dinosaur">](https://abdumutalipabay0.github.io/itwalks/robots/dino/) [<img src="assets/turtle.webp" width="118" alt="turtle">](https://abdumutalipabay0.github.io/itwalks/robots/turtle/) [<img src="assets/dog.webp" width="118" alt="small dog">](https://abdumutalipabay0.github.io/itwalks/robots/dog/) [<img src="assets/spider.webp" width="118" alt="spider">](https://abdumutalipabay0.github.io/itwalks/robots/spider/) [<img src="assets/cola.webp" width="118" alt="six legs that carry a can">](https://abdumutalipabay0.github.io/itwalks/robots/cola/)

One message made each of these. Click one and drive it. [What to say, what comes out, how it works](docs/any-robot.md)

## You already have a robot

A [Petoi Bittle](examples/bittle), an [Otto](examples/otto), a [Sesame](examples/sesame), the [spider with 12 SG90](examples/spider-regis), or one of your own: itwalks finds it a walk for its weight and its servos, and writes the program for the wires that are there.

You also get a page where anybody can drive your robot and throw balls at it. It is one file, so you can send it or put it on your site. These four are robots of other people, made from the files in their repositories. Click one and drive it:

[<img src="https://abdumutalipabay0.github.io/itwalks/robots/friends/mini-pupper-4/walk.webp" width="200" alt="Mini Pupper 4">](https://abdumutalipabay0.github.io/itwalks/robots/friends/mini-pupper-4/) [<img src="https://abdumutalipabay0.github.io/itwalks/robots/friends/sesame/walk.webp" width="200" alt="Sesame">](https://abdumutalipabay0.github.io/itwalks/robots/friends/sesame/) [<img src="https://abdumutalipabay0.github.io/itwalks/robots/friends/leika/walk.webp" width="200" alt="Leika Mini">](https://abdumutalipabay0.github.io/itwalks/robots/friends/leika/) [<img src="https://abdumutalipabay0.github.io/itwalks/robots/friends/albert/walk.webp" width="200" alt="Albert">](https://abdumutalipabay0.github.io/itwalks/robots/friends/albert/)

[Mini Pupper 4](https://github.com/mangdangroboticsclub/mini-pupper-4-sim) by MangDang, [Sesame](https://github.com/dorianborian/sesame-robot) by Dorian Todd, [Leika Mini](https://github.com/runeharlyk/SpotMicroESP32-Leika) by Rune Harlyk and [Albert](https://github.com/thinking0things/AlbertPro) by Cristiano Capone. The walks are ours.

MuJoCo files work, and so do most URDF files as people publish them. If you have [uv](https://docs.astral.sh/uv/) and git, one line tries it:

```bash
uvx --from git+https://github.com/abdumutalipabay0/itwalks itwalks walk crab          # then open crab-walk/robot.html
```

This crab comes with itwalks and has 18 MG996R. For your own robot, install the command:

```bash
pip install git+https://github.com/abdumutalipabay0/itwalks          # Python 3.11 or newer, in a virtual environment

itwalks walk my_robot.xml --servo MG90S --power "4 AA NiMH"
itwalks exam my_robot.xml my_controller.py --trust --servo MG90S --power "4 AA NiMH" -o my-exam     # with your own walk
```

`--trust`, because `exam` runs that Python file: read it first if it is not yours. No command writes over a file that itwalks did not write.

In a clone it is `uv run skills/itwalks/scripts/itwalks.py walk crab`.

Will your servos carry it? Ask the [calculator](https://abdumutalipabay0.github.io/itwalks/lab.html).

## What people say

> "your itwalks open-source robot dog project looks really cool!"<br>
> [adamheins](https://github.com/adamheins/xacrodoc/pull/11#pullrequestreview-6533477496), author of xacrodoc, a tool for robot models

> "The seven robots are a great example, and we appreciate that the bodies, gaits and test are all open."<br>
> [Frank-ZY-Dou](https://github.com/Frank-ZY-Dou/awesome-ai-3d-modeling-robotics/pull/20#issuecomment-8078691236), survey of AI for 3D modeling and robotics

> "very interesting benchmark for ECD! Nice work!"<br>
> [Yuxing-Wang-THU](https://github.com/Yuxing-Wang-THU/SurveyBrainBody/pull/11#issuecomment-8091656561), survey on brain-body co-design, which is what ECD stands for

> "Awesome research!"<br>
> [curieuxjy](https://github.com/curieuxjy/Awesome_Quadrupedal_Robots/pull/48#issuecomment-8015702091), Awesome Quadrupedal Robots

> "很有趣的项目👍🏻", a very interesting project<br>
> [OpenGithubs](https://github.com/OpenGithubs/weekly/pull/479#issuecomment-8082802107), a weekly about open source

## Checked by others

- [Glama](https://glama.ai/mcp/servers/abdumutalipabay0/itwalks) builds the MCP server and rates its seven tools: A.
- [buildwithclaude](https://github.com/davepoon/buildwithclaude/pull/1245#issuecomment-8113877809) looked through the skill before it became a plugin there, and confirmed "exact package pins with SHA-256 lockfiles".
- [Agent Skill Exchange](https://github.com/agentskillexchange/skills/pull/273#issuecomment-8095293777) took it in after its "catalog, upstream source, security and hosted checks passed".
- Corrections that came up while working on itwalks are now in [trimesh](https://github.com/mikedh/trimesh/pull/2823), in [arduino-pico](https://github.com/earlephilhower/arduino-pico/pull/3719), in the code for [SunFounder's robot-hat](https://github.com/sunfounder/robot-hat/pull/29), in the servo guide of [Spot Micro ESP32 Leika](https://github.com/runeharlyk/SpotMicroESP32-Leika/pull/203) and in [xacrodoc](https://github.com/adamheins/xacrodoc/pull/11).
- What itwalks does on your computer, and what it never does: [SECURITY.md](SECURITY.md).

## Listed in

The [survey of AI for 3D modeling and robotics](https://mit-cdfg.github.io/Survey-AI-for-3D-modeling-Robotics/#sub-robot-design-and-simulation) by MIT CSAIL's Computational Design and Fabrication Group (case R171), [Agentic Awesome Skills](https://github.com/sickn33/agentic-awesome-skills), the [survey on brain-body co-design](https://github.com/Yuxing-Wang-THU/SurveyBrainBody), [Awesome Quadrupedal Robots](https://github.com/curieuxjy/Awesome_Quadrupedal_Robots), [Awesome MuJoCo](https://github.com/Tadinu/awesome_mujoco), [Awesome Embodied AI](https://github.com/wadeKeith/Awesome-Embodied-AI), [Awesome Deep Reinforcement Learning](https://github.com/jgvictores/awesome-deep-reinforcement-learning), [Awesome Raspberry Pi](https://github.com/blackout314/awesome-raspberry-pi), [OSSDrop](https://ossdrop.com/tool/itwalks), the [Embedded Engineering Roadmap](https://github.com/m3y54m/Embedded-Engineering-Roadmap) and more. The open course [Dive into Embodied AI](https://github.com/datawhalechina/dive-into-embodied-ai) has [a lesson about finding a gait on a CPU](https://datawhalechina.github.io/dive-into-embodied-ai/en/docs/practices/quadruped/servo-gait-cmaes) that was inspired by itwalks and points to its exam. In Chinese, the [Robotics Notebooks](https://github.com/ImChong/Robotics_Notebooks/blob/main/wiki/entities/itwalks.md) explain how itwalks works, step by step. The [class resources](https://github.com/michaelshiloh/resourcesForClasses) of a robotics teacher use our [servo table](https://abdumutalipabay0.github.io/itwalks/servos.html).

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-abdumutalipabay0-itwalks-23334d27/badge.svg)](https://www.tensorblock.co/mcp/servers/github-abdumutalipabay0-itwalks-23334d27)
[![Listed in Awesome Agent Skills](https://sagargupta.online/awesome-skills/badge.svg)](https://github.com/Sagargupta16/awesome-skills)

If you build one, we would love to hear how it went: [tell us](https://github.com/abdumutalipabay0/itwalks/issues). Do you want to help? [This is how](CONTRIBUTING.md).

Tested in simulation.

MIT license. [Leung-Kam-Ho/ItWalks](https://github.com/Leung-Kam-Ho/ItWalks) is another, older project of the same name.
