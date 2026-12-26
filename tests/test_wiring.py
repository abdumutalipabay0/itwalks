"""`wiring`: a robot that stands on the table already. The program has to fit its pins, its directions and its horns, or there is none.
Run: python tests/test_wiring.py"""
import json
import math
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from test_board import BOARDS, CHIPS, Compiled, still, stranger  # noqa: E402
from test_itwalks import drive_for, gait_for, law, run, w  # noqa: E402

DOG = json.loads((Path(w.__file__).parent.parent / "robots/dog8.json").read_text(encoding="utf-8"))
NAMES = w.load_robot("dog8").names
PLACES = [9, 3, 12, 5, 2, 11, 4, 8]
WAYS = [1, -1, -1, 1, 1, -1, -1, -1]


def wiring(how="pin", places=PLACES, ways=WAYS, each=None, **all_):
    """A `wiring` for the dog with 8 servos. each: more for some joints."""
    joints = {n: {how: p, "direction": d, **(each or {}).get(n, {})} for n, p, d in zip(NAMES, places, ways)}
    return {**({"board": "Nano"} if how == "pin" else {}), **({"pulse": 1500} if how != "id" else {"angle": 180}), **all_, "joints": joints}


def dog(w_=None, servo=None, **k):
    return w.Robot({**DOG, "wiring": w_ if w_ is not None else wiring(**k), **({"servo": servo} if servo else {})})


class Reading(unittest.TestCase):
    def refused(self, words, w_=None, **k):
        with self.assertRaisesRegex(w.Problem, words) as e:
            dog(w_, **k)
        self.assertLess(len(str(e.exception)), 330)
        return str(e.exception)

    def test_each_mistake_gets_a_sentence(self):
        a, b, c = NAMES[:3]
        one = lambda n, **k: dict(each={n: k})
        for words, k in (
                (rf"pin 9 is given to {a} and to {b}", one(b, pin=9)),
                (rf"{a} is on pin 1, and there Nano cannot move a servo. It can on 2 to 13 and A0 to A5", one(a, pin=1)),
                (rf"{a} is on pin A6, ", one(a, pin="A6")),
                (rf"pin A1 is given to {a} and to {b}", dict(each={a: {"pin": 15}, b: {"pin": "a1"}})),          # the same pin by its two names
                (r"ESP32 cannot move a servo", dict(board="ESP32", each={a: {"pin": 34}})),
                (r"the pins 2 \(\w+\) and 18 \(\w+\) of a Pico always get the same pulse", dict(board="Pico", each={NAMES[5]: {"pin": 18}})),
                (r"does not know the pins of the board 'Teensy'", dict(board="Teensy")),
                (r"pins of which board", dict(board="")),
                (rf"direction of {c} is 1 .* or -1, not 2", one(c, direction=2)),
                (rf"direction of {c} is 1 .* or -1, not True", one(c, direction=True)),
                (rf"\"pulse\" of {c} is a number of microseconds \(90 degrees .* are 1472\), from 500 to 2500, not 90", one(c, pulse=90)),
                (rf"\"pulse\" of {c} is a number of microseconds, from 500 to 2500, not '1500-1600'", one(c, pulse="1500-1600")),
                (rf"trim of {c} is a number of degrees, from -30 to 30, not 45", one(c, trim=45)),
                (rf"\"travel\" of {c} is how many degrees .*Not '270'", one(c, travel="270")),
                (rf"\"travel\" of {c}", one(c, travel=[180, 2500, 500])),
                (rf"\"at\" of {c} is the angle of the joint", one(c, at="straight")),
                (rf"{c} is described at 200 degrees, and it turns only from", one(c, at=200)),
                (rf"standing, {a} would need \d+ to \d+ us|standing, {a} would need \d+ us", one(a, pulse=2450, trim=9)),
                (rf"in the setup, {a} would need 2\d\d\d us, and its servo takes 500 to 2500", one(a, pulse=2450, trim=9, at=50)),
                (rf"wiring of {a}: unknown key\(s\) \['pins'\]", one(a, pins=3)),
                (rf"{a} needs one of these", one(a, channel=3)),
                (r"wiring: unknown key\(s\) \['bord'\]", dict(bord="Nano")),
                (r"\"angle\" is for bus servos. For .* write \"pulse\"", one(a, angle=90)),
                (r"\"pulse\" is for servos that get pulses", dict(how="id", places=range(1, 9), pulse=1500))):
            with self.subTest(words):
                self.refused(words, **k)
        whole = wiring()
        self.refused("nothing is said about " + NAMES[7], {**whole, "joints": {k: v for k, v in whole["joints"].items() if k != NAMES[7]}})
        self.refused("there is no joint 'hip'. This robot has " + NAMES[0], {**whole, "joints": {**whole["joints"], "hip": {"pin": 13}}})
        self.refused('has no "pulse"', {k: v for k, v in whole.items() if k != "pulse"})
        self.refused("some joints have a channel and others a pin", {**whole, "joints": {**whole["joints"], a: {"channel": 1}}})
        self.refused('it needs "joints"', {"board": "Nano"})
        self.refused("expected", [1, 2])
        twelve = {**json.loads((Path(w.__file__).parent.parent / "robots/hexapod12.json").read_text(encoding="utf-8"))}
        names = w.Robot(twelve).names + ["one more"]
        with self.assertRaisesRegex(w.Problem, "there is no joint 'one more'"):
            w.Robot({**twelve, "wiring": {"board": "Uno", "pulse": 1500, "joints": {n: {"pin": 2 + i} for i, n in enumerate(names)}}})

    def test_the_words_about_the_pins_are_the_pins(self):
        for name, (pins, says, most) in w.CAN.items():
            read = []
            for a, b in re.findall(r"(A?\d+)(?: to (A?\d+))?", says):
                s = "A" * a.startswith("A")
                read += [f"A{k}" if s else k for k in range(int(a.strip("A")), int((b or a).strip("A")) + 1)]
            self.assertEqual(sorted(map(str, read)), sorted(map(str, pins)), name)
            if name in w.CHIPS:                                                     # nobody chooses for these: there is always a `wiring`
                self.assertEqual((name in w.PINS, most), (False, 8), name)
                continue
            self.assertLessEqual(set(w.PINS[name][1]), set(pins), name)             # what we choose for a new robot is possible
            self.assertGreaterEqual(len(pins), min(most, 12))

    def test_a_wiring_that_does_not_fit_the_servo_or_the_options(self):
        r = dog(servo="STS3215")                                                    # `motors` tries many servos on one robot: it may be drawn, but gets no program
        with self.assertRaisesRegex(w.Problem, "STS3215 sits on a serial bus, where it has an \"id\""):
            w.sketch(r, still(r))
        with self.assertRaisesRegex(w.Problem, "MG90S gets pulses"):
            r = dog(how="id", places=range(1, 9), servo="MG90S")
            w.sketch(r, still(r))
        with self.assertRaisesRegex(w.Problem, "--board pca9685: `wiring` says something else"):
            w.plugs(dog(), "pca9685")
        self.assertEqual((w.plugs(dog(), "pins"), w.plugs(dog(), None), w.plugs(dog(how="channel"), None)), ("pins", "pins", "pca9685"))
        with self.assertRaisesRegex(w.Problem, "--phone needs an ESP32, and by `wiring` this robot has a Nano"):
            w.remote_fits(dog(), "pins", True, "", False)
        with self.assertRaisesRegex(w.Problem, f"motion sensor needs the pins A4 and A5, and there {NAMES[1]} is plugged in"):
            r = dog(each={NAMES[1]: {"pin": "A4"}})
            w.sketch(r, gait_for(r), "pins")
        self.assertEqual(w.button_pin(dog(), "pins", "7"), (7, {}))
        with self.assertRaisesRegex(w.Problem, "--button 9: .* Free on a Uno, Nano: 6, 7, 10, A1"):
            w.button_pin(dog(), "pins", "9")

    def test_other_legs_other_wires(self):
        self.assertNotIn("wiring", w.with_legs({**DOG, "wiring": wiring()}, 3))
        a, b = (w.limits(r, legs=(1.0,), threads=1) for r in (dog(), w.Robot(DOG)))         # and its numbers are those of the same robot without wires
        self.assertEqual(json.dumps(a, default=str), json.dumps(b, default=str))


@unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
class Program(Compiled):
    def moves(self, r, board=None, flags=BOARDS["Uno, Nano"], places=None, ids=False):
        """The program on a simulated board: every servo gets what somebody wrote down, standing and walking, on the place that he wrote down."""
        g = still(r, drive=drive_for(r))
        text = w.sketch(r, g, board or w.board_for(r) or "pca9685")
        self.build(text, flags)
        self.ready()
        if places:
            self.env["WIDE"] = "1"
        got = self.play(160, "10:w", "90:sd")
        us = 1500 + got * 2000 / math.pi
        us = us[:, [p - ids for p in places]] if places else us
        e = w.commands(np.array([(1, 0, 0, 1)] * 80 + [(-g["drive"]["back"], 0, -1, 1)] * 70, float)[:, None], 150)[:, 0]
        q = np.array([r.home[r.qadr]] * 10 + [law(r, g, i, e[i]) for i in range(150)])
        return text, us, w.sent(r, q)

    def test_pins_and_directions(self):
        r = dog()
        text, us, want = self.moves(r)
        self.assertEqual(self.pins, dict(enumerate(PLACES)))
        np.testing.assert_allclose(us, want, atol=1.2)
        q = (us - 1500) / 636.62 * WAYS                                             # by hand: 636.62 us are a radian, and the wrong way round is wrong
        np.testing.assert_allclose(q[:10], np.tile(r.home[r.qadr], (10, 1)), atol=.003)
        self.assertEqual(text.count("const byte PINS[] = {"), 2)                    # that board, and the empty list for all others: there a pin would move another leg
        self.assertIn("does not know the pins of your board", self.build(text, BOARDS["Mega"], ok=False))
        self.assertEqual(text.count("const float US_PER_RAD = 636.6;"), 1)
        self.build(text, BOARDS["Uno, Nano"])
        self.play(200, "0:c", "150:p")
        self.assertIn(f"0 {NAMES[0]}  pin 9  trim 0\n1 {NAMES[1]}  pin 3  trim 0 reversed\n", self.said)

    def test_the_other_boards(self):
        for board, name, places in (("Mega", "Mega", [44, 3, 53, 5, 2, 11, 4, 55]), ("ESP32", "ESP32", [33, 5, 15, 14, 32, 18, 13, 12]), ("esp32", "ESP32, old core", [23, 4, 12, 33, 19, 15, 13, 32]), ("Raspberry Pi Pico", "Pico", [0, 1, 18, 3, 28, 5, 6, 7])):
            with self.subTest(name):
                r = dog(board=board, places=places)
                text, us, want = self.moves(r, flags=BOARDS[name])
                np.testing.assert_allclose(us, want, atol=1.2)
                self.assertEqual([self.pins[i] for i in range(8)], [15 if p == 55 else p for p in places])                 # 55 is A1 on a Mega, and A1 is 15 in our stand-in
    def test_the_small_chips_of_espressif(self):
        """ESP32-S2 and S3 count a pulse in 14 bits. Asked for 16, as an ESP32, they make none at all, and no servo would move."""
        places = [4, 13, 1, 10, 6, 14, 2, 8]
        for name, flags in CHIPS.items():
            with self.subTest(name):
                r = dog(board=name.split(",")[0], places=places)
                text, us, want = self.moves(r, flags=flags)
                np.testing.assert_allclose(us, want, atol=1.2)                      # 14 bits: steps of 1.22 us
                self.assertEqual([self.pins[i] for i in range(8)], places)
                self.build(text.replace("50, 14)", "50, 16)"), flags)
                self.play(150, "5:c")
                self.assertEqual(self.starts, {})                                   # the stand-in is as strict as the chip
                self.assertIn("does not know the pins of your board", self.build(text, BOARDS["ESP32"], ok=False))
                self.build(w.sketch(r, still(r), "pins", button="0"), flags)        # the button BOOT of the board
        for called in ("LOLIN S2 Mini", "ESP32 S2", "esp32-s2 mini"):
            self.assertEqual(dog(board=called, places=places).wiring["board"], "ESP32-S2")
        r = dog(board="S2 Mini", places=places)
        text = w.sketch(r, still(r), "pins", "1234-5678")
        for part in ("// PHONE: this one is for an ESP32-S2. It opens", "// Board: an ESP32-S2.", "BATTERY_PIN = 5.", "const float ADC_STEP = 0.001;", ": analogReadMilliVolts(BATTERY_PIN) *"):
            self.assertIn(part, text)
        self.assertNotIn("32 to 39", text)
        self.assertNotIn("MilliVolts", w.sketch(dog(board="ESP32", places=[4, 13, 18, 19, 23, 25, 26, 27]), still(r), "pins", "1234-5678"))
        for name, flags in CHIPS.items():                                           # the battery: 2S and a divider of 3, so 6.6 V are 2.2 V at the pin
            with self.subTest(name):
                fed = dog(board=name.split(",")[0], places=places)
                fed.supply = "2S LiPo 1000 mAh 25C, 5 V 5 A BEC"
                self.build(w.sketch(fed, still(fed), "pins").replace("BATTERY_PIN = -1", "BATTERY_PIN = 5"), flags)
                self.play(300, "0!volts=8.4", "5:g", "20:w", "100!volts=6.9")
                self.assertNotIn("Battery low", self.said)
                self.play(600, "0!volts=8.4", "5:g", "20:w", "100!volts=6.3")
                self.assertIn("Battery low", self.said)
        for words, k in ((r"ESP32-S2 cannot move a servo. It can on 1 to 18, 21 and 33 to 42", dict(board="ESP32-S2", places=[19, *places[1:]])),
                         (r"ESP32-S3 cannot move a servo", dict(board="ESP32-S3", places=[35, *places[1:]]))):
            with self.assertRaisesRegex(w.Problem, words):
                dog(**k)
        with self.assertRaisesRegex(w.Problem, "--button 1: that pin is not free on any of the boards. Free on an ESP32-S2: 3, 5, 7"):
            w.button_pin(r, "pins", "1")
        six = json.loads((Path(w.__file__).parent.parent / "robots/hexapod12.json").read_text(encoding="utf-8"))
        with self.assertRaisesRegex(w.Problem, "ESP32-S2 moves 8 servos at most, and this robot has 12"):
            w.Robot({**six, "wiring": {"board": "ESP32-S2", "pulse": 1500, "joints": {n: {"pin": 1 + i} for i, n in enumerate(w.Robot(six).names)}}})

    def test_an_esp32_with_a_phone_and_a_button(self):
        r = dog(board="ESP32", places=[33, 5, 15, 14, 32, 18, 13, 12])
        self.assertIn("const byte PINS[] = {33, 5, 15, 14, 32, 18, 13, 12};", w.sketch(r, still(r), "pins", "1234-5678", "4"))      # with a phone and a button
        self.assertEqual(w.button_pin(r, "pins", "4", True), (4, {}))

    def test_a_horn_that_sits_85_degrees_away(self):
        """As on a Petoi Bittle: 290 degrees over 500 to 2500 us, and standing the front shoulders are 85 degrees from the middle of the servo. A program that begins at 1500 us breaks something."""
        per = 2000 / 290
        far = {n: {"pulse": round(1500 + d * (85 if n.startswith("fore0") else -25) * per)} for n, d in zip(NAMES, WAYS)}
        r = dog(each=far, travel=290)
        np.testing.assert_allclose(w.middles(r), 0)                                 # the setup goes to the pose that is known, not to the middle of the servo
        for how, flags in (("pin", BOARDS["Uno, Nano"]), ("channel", [])):
            r = dog(how=how, each=far, travel=290)
            text, us, want = self.moves(r, flags=flags, places=PLACES if how == "channel" else None)
            np.testing.assert_allclose(us, want, atol=1.2 if how == "pin" else 3.2)
            np.testing.assert_allclose(us[0], [far[n]["pulse"] + d * per * math.degrees(a) for n, d, a in zip(NAMES, WAYS, r.home[r.qadr])], atol=1.2 if how == "pin" else 3.2)
            self.env["WATCH"] = "1"
            seen = 1500 + self.play(900, "5:c", "500:x") * 2000 / math.pi           # not once, not even at the first pulse, does a shoulder go near the middle
            seen = seen[:, PLACES] if how == "channel" else seen
            front = [i for i, n in enumerate(NAMES) if n.startswith("fore0")]
            self.assertGreater(np.nanmin(np.abs(seen[:, front] - 1500)), 250)

    def test_other_servos(self):
        for travel, k in (({"travel": 270}, 424.4), ({"travel": [120, 900, 2100]}, 573.0)):
            r = dog(**travel)
            text, us, want = self.moves(r)
            self.assertIn(f"US_PER_RAD = {k}", text)
            np.testing.assert_allclose(us, want, atol=1.2)
        self.assertIn("PULSE_MIN = 900, PULSE_MAX = 2100", text)
        r = dog(each={NAMES[0]: {"travel": 270}, NAMES[5]: {"travel": [180, 544, 2400], "pulse": 1472}})      # one of them is another one
        text, us, want = self.moves(r)
        self.assertNotIn("US_PER_RAD", text)
        np.testing.assert_allclose(us, want, atol=1.2)

    def test_a_small_difference_is_a_trim(self):
        """90 degrees of Arduino's Servo library are 1472 us. The setup shows that as a trim, and + and - change it."""
        r = dog(pulse=1472, each={NAMES[2]: {"trim": 4}})
        self.assertEqual(r.wiring["trim"].tolist(), [-5, -5, 3] + [-5] * 5)
        text, us, want = self.moves(r)
        self.assertIn("US_PER_RAD = 636.6;", text)
        self.assertAlmostEqual(us[0, 0], 1472 + 636.6 * r.home[r.qadr][0], delta=1.5)
        np.testing.assert_allclose(us, want, atol=1.2)

    def test_channels_of_two_servo_boards(self):
        places = [14, 9, 6, 1, 17, 8, 7, 31]
        r = dog(how="channel", places=places)
        text, us, want = self.moves(r, flags=[], places=places)
        np.testing.assert_allclose(us, want, atol=3.2)
        self.assertIn("plus 2 PCA9685 servo drivers", text)
        self.assertIn("Adafruit_PWMServoDriver(0x41)", text)
        self.play(200, "0:c", "150:p")
        self.assertIn(f"4 {NAMES[4]}  channel 17  trim 0", self.said)
        self.assertIn(f"| {NAMES[4]} | MG90S | 0x41 | channel 1 | 1 | 1500 us |" if DOG.get("servo") == "MG90S" else "| 0x41 | channel 1 | 1 | 1500 us |", w.parts(r, still(r), {}, "pca9685"))

    def test_ids_on_a_bus(self):
        ids = [3, 1, 2, 8, 5, 7, 6, 4]
        for servo in ("STS3215", "XL430-W250"):
            for angle in (180, 200):
                r = dog(how="id", places=ids, servo=servo, angle=angle)
                g = still(r, drive=drive_for(r))
                self.build(w.sketch(r, g), [])
                self.ready()
                got = np.degrees(self.play(60, "10:w")[:, [i - 1 for i in ids]]) + 180
                q = np.array([r.home[r.qadr]] * 10 + [law(r, g, i) for i in range(50)])
                np.testing.assert_allclose(got, w.sent(r, q), atol=.2)
                np.testing.assert_allclose(got[0], angle + np.degrees(r.home[r.qadr]) * WAYS, atol=.2)
        self.play(200, "0:c", "150:p")
        self.assertIn(f"0 {NAMES[0]}  id 3  trim 0", self.said)

    def test_forgetting_goes_back_to_the_file(self):
        r = dog(pulse=1472)
        self.build(w.sketch(r, still(r), "pins"), BOARDS["Uno, Nano"])
        self.play(400, "0:c", "150:0f+++S", "200:RS", "250:p")
        self.assertIn("Back to the numbers of this file", self.said)
        self.assertIn(f"1 {NAMES[1]}  pin 3  trim -5 reversed", self.said)
        self.assertEqual(self.said.split("Back to")[1].count(f"0 {NAMES[0]}  pin 9  trim -5\n"), 2)       # R shows it, and p

    def test_a_corrected_wiring_is_not_overruled_by_a_saved_setup(self):
        a, b = dog(), dog(ways=[-WAYS[0], *WAYS[1:]])
        self.build(w.sketch(a, still(a), "pins"), BOARDS["Uno, Nano"])
        self.ready()
        rom = Path(self.env["EEPROM"]).read_bytes()
        self.assertFalse(np.isnan(self.play(20)).any())
        self.build(w.sketch(b, still(b), "pins"), BOARDS["Uno, Nano"])
        Path(self.env["EEPROM"]).write_bytes(rom)
        self.assertTrue(np.isnan(self.play(20)).all())
        self.assertIn("New robot", self.said)
        self.assertEqual(w.sketch(a, still(a), "pins"), w.sketch(dog(), still(a), "pins"))

    def test_a_direction_that_nobody_knows_is_said(self):
        k = wiring()
        for n in NAMES[:2]:
            del k["joints"][n]["direction"]
        r = dog(k)
        text = w.sketch(r, still(r), "pins")
        self.assertIn(f"// NOT KNOWN: which way {NAMES[0]}, {NAMES[1]} turn. In the setup t and f find it.", text)
        self.assertIn("| not known: `t`, then `f` | 1500 us |", w.parts(r, still(r), {}, "pins"))
        self.assertNotIn("NOT KNOWN", w.sketch(dog(), still(r), "pins"))

    def test_the_battery_gets_another_pin(self):
        r = dog(each={NAMES[0]: {"pin": "A0"}})
        text = w.sketch(r, still(r), "pins")
        self.assertIn("Example: BATTERY_PIN = A1.", text)
        self.assertIn("BATTERY_PIN = A1", w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.), weights=w.weights(r)), "pins"))
        self.build(text, BOARDS["Uno, Nano"])


class Reach(unittest.TestCase):
    def test_a_walk_that_the_servo_cannot_follow(self):
        r = dog(each={NAMES[3]: {"pulse": 2000}})                                   # 45 degrees from the middle: 45 are left on one side
        g = still(r)
        w.sketch(r, dict(g, **{k: (np.array(g[k]) * .3).tolist() for k in w.WAVES}), "pins")
        g["sin"][3] = -1.0
        with self.assertRaisesRegex(w.Problem, rf"in this walk {NAMES[3]} would need \d+ to 2\d\d\d us, and its servo takes 500 to 2500: by `wiring` the joint reaches from -135 to 45 degrees"):
            w.sketch(r, g, "pins")

    def test_the_first_pose_is_one_that_it_can_take(self):
        r = dog()
        first, _ = w.first_pose(r)
        self.assertGreater(np.abs(first - r.home[r.qadr]).max(), .5)
        k = int(np.argmax(np.abs(first - r.home[r.qadr])))
        d = WAYS[k] * np.sign(first[k] - r.home[r.qadr][k])
        r = dog(each={NAMES[k]: {"pulse": 1500 + int(d) * 600}})                    # the folded leg would need more than 2500 us, or less than 500
        self.assertTrue(w.not_reached(r, first, first))
        np.testing.assert_array_equal(w.first_pose(r)[0], r.home[r.qadr])

    def test_it_is_said_before_the_search(self):
        with tempfile.TemporaryDirectory() as t:
            f = Path(t, "robot.json")
            f.write_text(json.dumps({**DOG, "wiring": wiring(each={NAMES[3]: {"pulse": 2200}})}), encoding="utf-8")
            code, out, err = run("walk", str(f), "-o", f"{t}/out")
            self.assertEqual((code, out), (2, ""))
            self.assertRegex(err, rf"wiring: {NAMES[3]} would need .* the joint reaches from -\d+ to \d+ degrees. The walk may use the whole `range`")
            self.assertFalse(Path(t, "out").exists())
            code, out, _ = run("check", str(f), "-o", t)
            self.assertIn("wiring (Nano): " + NAMES[0] + " pin 9, ", out)
            self.assertRegex(out, rf"Wiring: {NAMES[3]} would need")


class Shown(unittest.TestCase):
    def test_the_page_and_the_list(self):
        r = dog(about="As in my old program")
        B = w.build_view(r)
        self.assertEqual([j["mid"] for j in B["joints"]], [f"On pin {p}" for p in PLACES])
        self.assertEqual(B["head"], "With the letter c it should stand like this")
        text = w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.), weights=w.weights(r)), "pins")
        self.assertIn("| Joint | Servo | Uno, Nano | Direction | In the setup |", text)
        for n, p, d in zip(NAMES, PLACES, WAYS):
            self.assertRegex(text, rf"\| {n} \| \w+ \| pin {p} \| {d} \| 1500 us \|")
        self.assertIn("As `wiring` in the robot file says: As in my old program. Horns and wires stay as they are.", text)
        self.assertNotIn("Screw the horns", text)
        self.assertIn("| Controller: Uno or Nano |", text)
        self.assertEqual(w.horns(r), "")

    def test_no_program_with_a_reason(self):
        r = dog("Its horns sit elsewhere, and nobody has measured where")
        self.assertIsNone(r.wiring)
        with tempfile.TemporaryDirectory() as t:
            ino, why = w.write_sketch(r, still(r), t, "pins")
            self.assertEqual((ino, why), (None, "Its horns sit elsewhere, and nobody has measured where"))
        text = w.parts(r, still(r), dict(power=w.power_plan(r, 2., 3.), weights=w.weights(r)), "pins", why)
        self.assertIn(f"**There is no program for the board: {why}.**", text)
        self.assertNotIn("Which servo goes where", text)
        self.assertNotIn("Send `c`", text)


class Text(unittest.TestCase):
    def test_the_example_in_the_text_is_understood(self):
        text = (Path(w.__file__).parent.parent / "references/sketch.md").read_text(encoding="utf-8")
        block = json.loads("{" + re.search(r'```json\n("wiring": .*?)\n```', text, re.S)[1] + "}")["wiring"]
        self.assertEqual(block["joints"].pop("..."), "every joint")
        free = [p for p in range(2, 14) if p not in [x["pin"] for x in block["joints"].values()]]
        block["joints"].update({n: {"pin": free.pop()} for n in NAMES if n not in block["joints"]})
        r = dog(block)
        self.assertEqual((r.wiring["zero"][NAMES.index("fore0_R")], round(math.degrees(w.middles(r)[NAMES.index("fore0_R")]))), (1610, 20))
        for k in {"pin", "channel", "id", "board", "angle"} | w.EACH:
            self.assertIn(f"`{k}`", text)
        self.assertEqual([round(544 + 10.31 * a) for a in (0, 90, 180)], [544, 1472, 2400])


class Command(Compiled):
    """`sketch`: the program again, from the robot and its gait.json."""

    def test_it_is_the_program_of_walk(self):
        with tempfile.TemporaryDirectory() as t:
            f = Path(t, "robot.json")
            f.write_text(json.dumps({**DOG, "wiring": wiring()}), encoding="utf-8")
            code, out, err = run("walk", str(f), "--walks", "300", "--once", "--threads", "2", "--no-video", "--no-steer", "--power", "4 AA NiMH", "-o", f"{t}/out")
            self.assertIn(code, (0, 1), err)
            self.assertIn(f"As `wiring` says: {NAMES[0]} pin 9, ", out)
            self.assertNotIn("--board pca9685", out)
            ino = Path(t, "out/arduino/dog8/dog8.ino")
            first = ino.read_text(encoding="utf-8")
            code, out, err = run("sketch", str(f), f"{t}/out/gait.json", "--power", "4 AA NiMH")
            self.assertEqual((code, err), (0, ""))
            self.assertEqual(ino.read_text(encoding="utf-8"), first)
            self.assertEqual([p.name for p in ino.parent.iterdir()], ["dog8.ino"])
            ino.write_text(first + "// mine\n", encoding="utf-8")                    # somebody worked on it
            for k, name in enumerate(("dog8.ino.old", "dog8.ino.old2")):
                code, out, _ = run("sketch", str(f), f"{t}/out/gait.json", *["--button", "7"] * k)
                self.assertIn(f"There was another program. It is now {name}", out)
            self.assertTrue(Path(ino.parent, "dog8.ino.old").read_text(encoding="utf-8").endswith("// mine\n"))
            self.assertIn("BUTTON_PIN = 7", ino.read_text(encoding="utf-8"))
            kept = ino.read_bytes()
            code, _, err = run("sketch", str(f), f"{t}/out/gait.json", "--phone")
            self.assertEqual(code, 2)
            self.assertIn("needs an ESP32", err)
            self.assertEqual(ino.read_bytes(), kept)

    @unittest.skipUnless(shutil.which("c++"), "no C++ compiler")
    def test_somebody_elses_file(self):
        with tempfile.TemporaryDirectory() as t:
            xml = stranger(t)
            r = w.Robot(xml, "flat", "MG90S")
            g = still(r)
            Path(t, "gait.json").write_text(json.dumps(g), encoding="utf-8")
            W = dict(board="Mega", pulse=1400, at="middle", direction=-1, joints={n: {"pin": 30 + i} for i, n in enumerate(r.names)})
            Path(t, "wires.json").write_text(json.dumps(W), encoding="utf-8")
            args = ("sketch", xml, f"{t}/gait.json", "--servo", "MG90S", "--wiring", f"{t}/wires.json", "-o", f"{t}/out")
            code, out, err = run(*args)
            self.assertEqual((code, err), (0, ""))
            self.assertIn("FL_hip pin 30, FL_knee pin 31", out)
            self.build(next(Path(t, "out").rglob("*.ino")).read_text(encoding="utf-8"), BOARDS["Mega"])
            self.ready()
            us = 1500 + self.play(60, "10:w") * 2000 / math.pi
            want = 1400 - 636.62 * (np.array([law(r, g, i) for i in range(50)]) - np.radians([40, -90] * 4))
            np.testing.assert_allclose(us[10:], want, atol=2)
            self.assertEqual(self.pins, {i: 30 + i for i in range(8)})
            for change, words in ((dict(at=None), None), (dict(joints={"FL_hip": {"pin": 30}}), "nothing is said about FL_knee")):
                Path(t, "wires.json").write_text(json.dumps({k: v for k, v in {**W, **change}.items() if v is not None}), encoding="utf-8")
                code, _, err = run(*args)
                self.assertEqual(code, 2 if words else 0, err)                      # the file says how it stands, so "at" may be missing
                self.assertIn(words or "", err)
            code, _, err = run("sketch", "dog8", f"{t}/gait.json", "--wiring", f"{t}/wires.json")
            self.assertEqual(code, 2)
            self.assertIn("A robot.json has the key `wiring`", err)

    def test_the_same_robot_on_another_board(self):
        with tempfile.TemporaryDirectory() as t:
            one, two = Path(t, "robot.json"), Path(t, "other.json")
            one.write_text(json.dumps({**DOG, "wiring": wiring()}), encoding="utf-8")
            two.write_text(json.dumps(wiring(board="ESP32-S3", places=[4, 5, 6, 7, 10, 11, 12, 13])), encoding="utf-8")
            a, b = w.load_robot(str(one)), w.load_robot(str(one), wiring=str(two))
            self.assertEqual((a.wiring["board"], a.wiring["place"], b.wiring["board"], b.wiring["place"]), ("Uno, Nano", PLACES, "ESP32-S3", [4, 5, 6, 7, 10, 11, 12, 13]))
            np.testing.assert_array_equal(a.wiring["way"], b.wiring["way"])

    def test_a_file_without_a_pose_has_to_say_at_which_angle(self):
        with tempfile.TemporaryDirectory() as t:
            xml = Path(stranger(t))
            xml.write_text(re.sub(r"<keyframe>.*?</keyframe>", "", xml.read_text(encoding="utf-8"), flags=re.S), encoding="utf-8")
            r = w.Robot(str(xml), "flat", "MG90S")
            self.assertFalse(r.posed)
            W = dict(board="Uno", pulse=1500, joints={n: {"pin": 2 + i, "direction": 1} for i, n in enumerate(r.names)})
            with self.assertRaisesRegex(w.Problem, "at which angle of the joint does the servo of FL_hip get this pulse"):
                w.read_wiring(W, r)
            self.assertEqual(w.read_wiring({**W, "at": "middle"}, r)[0]["mid"].round(3).tolist(), np.radians([40, -90] * 4).round(3).tolist())


if __name__ == "__main__":
    unittest.main()
