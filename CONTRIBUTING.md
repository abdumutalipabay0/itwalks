# Helping with itwalks

You do not have to write code to help.

- **You built something**: a leg, a whole dog, another robot. Tell us how it went in an [issue](https://github.com/abdumutalipabay0/itwalks/issues), also if something did not fit. Photos help a lot.
- **You measured a servo**: with a stick, a scale and the voltage at which you measured. Send the name, the numbers and how you did it. The [table](skills/itwalks/references/servos.md) says for every number where it comes from.
- **Something is wrong or hard to understand**: write what you typed, what came out and what you expected.

## Changing the code

Fork the repository, make a branch and open a pull request. One topic for each pull request, please.

The [list of the parts](skills/itwalks/scripts/itwalks_core/__init__.py) says what lies where. The dog is drawn in [dog/dog.py](dog/dog.py), the program for the ESP32 lies in [firmware](firmware), the site in [web](web).

Run the tests of the part that you changed. You need Python 3.11 or newer:

```bash
python -m pip install --require-hashes -r skills/itwalks/scripts/requirements.txt
python tests/test_urdf.py          # each file in tests/ runs alone
```

GitHub runs all of them on Linux, Windows and macOS when you open the pull request.

A change that makes itwalks behave differently needs a test that fails without it. Numbers for servos need a source.

What you send comes under the [MIT license](LICENSE) of the project.
