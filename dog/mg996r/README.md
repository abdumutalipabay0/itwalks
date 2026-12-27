# The dog for MG996R servos

![The smaller dog](pictures/hero.webp)

Drawn, calculated and walked in simulation; so the guide begins with one leg.

The same body with shorter legs: thigh 80 mm, shin 85 mm, 2.7 kg, back 211 mm above the floor. You build it the same way: print, screw, plug in anywhere, one button, your phone. On [flash.html](https://abdumutalipabay0.github.io/itwalks/flash.html#dog-mg996r) *Dog, MG996R* has to be underlined.

**It is at the edge.** In the simulation it walks with 0.17 m/s in 98 of 100 hard worlds, with one problem: with worn servos or an empty battery it does not always get up from its lowest pose ([report](walk/report.md)). Back it goes with 0.11 m/s, and it turns by 35 degrees a second. A SpotMicro with these servos and longer legs [stands, but falls when it walks](https://github.com/mike4192/spotMicro/issues/66).
Test one servo before you buy twelve. If you have to buy servos anyway, take DS3235 or DS3225: they carry the [larger dog](../README.md) with room to spare.

| | |
|---|---|
| [parts.md](parts.md) | what to buy and to print |
| [build.md](build.md) | the 17 steps; the pictures of the parts show the larger dog |
| `print/`, `arduino/`, `walk/`, `robot.xml` | as [there](../README.md) |

Written by `uv run dog.py make SERVO=MG996R`. If you build one, we would love to hear how it went: [tell us](https://github.com/abdumutalipabay0/itwalks/issues).
