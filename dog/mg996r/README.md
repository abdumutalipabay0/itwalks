# The dog for MG996R servos

![The smaller dog](pictures/hero.webp)

You print this dog on a 3D printer, screw it together and drive it with your phone. It has the body of the [larger dog](../README.md) and shorter legs: thigh 80 mm, shin 85 mm, back 211 mm above the floor. It weighs 2.7 kg. You build it the same way. Begin with one leg: two servos are enough for it.

The program comes from [flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html#dog-mg996r). *Dog, MG996R* has to be underlined there.

**This dog needs all the strength that MG996R servos have.** It walks 17 cm a second, back 11 cm a second, and turns by 35 degrees a second. With worn servos or an empty battery it does not always get up from its lowest pose: the [report](walk/report.md) has the numbers. A SpotMicro with these servos and longer legs [stands, but falls when it walks](https://github.com/mike4192/spotMicro/issues/66).
Test one servo before you buy twelve. If you have to buy servos anyway, take DS3235 or DS3225: they carry the [larger dog](../README.md) with room to spare.

| | |
|---|---|
| [parts.md](parts.md) | what to buy and to print |
| [build.md](build.md) | the 17 steps; the pictures of the parts show the larger dog |
| `print/`, `arduino/`, `walk/`, `robot.xml` | as [there](../README.md) |

Written by `uv run dog.py make SERVO=MG996R`. If you build one, we would love to hear how it went: [tell us](https://github.com/abdumutalipabay0/itwalks/issues).
