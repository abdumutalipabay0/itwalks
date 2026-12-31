"""follow_ball.py: what it sees in drawn pictures, what it decides, and the way to the ball in a small flat world. Needs only numpy. Run: python tests/test_follow_ball.py     (about 4 s)"""
import math
import sys
import types
import unittest
import unittest.mock
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "dog"))
import follow_ball as f  # noqa: E402

W, H, FOCAL = 320, 180, 228.6                                   # as Camera Module 3 gives them
LENS, BALL = .197, .065                                         # meters above the floor; how wide
Y, X = np.mgrid[:H, :W]
ORANGE, WOOD = (240, 95, 15), (168, 117, 71)


def picture(x=None, y=0, r=0, color=ORANGE, floor=(150, 150, 150), light=1.0, seed=1):
    """A wall, a floor with this color, and a ball in it"""
    a = np.where((Y > H / 2)[..., None], floor, (215, 215, 210)).astype(float)
    if x is not None:
        a[(X - x) ** 2 + (Y - y) ** 2 < r * r] = color
    return np.clip(a * light + np.random.default_rng(seed).normal(0, 4, a.shape), 0, 255).astype("u1")


def seen_at(far, side, **more):
    """The ball on the floor, so far and so many degrees to the left"""
    deep = far * math.cos(math.radians(side))
    return picture(W / 2 - FOCAL * math.tan(math.radians(side)), H / 2 + FOCAL * (LENS - BALL / 2) / deep, FOCAL * BALL / 2 / deep, **more)


class Seeing(unittest.TestCase):
    def test_direction_and_distance(self):
        for floor in ((150, 150, 150), WOOD, (40, 40, 45), (120, 50, 45)):
            for light in (1, (1.1, .95, .7), .4):
                for far, side in ((.4, 0), (.6, 12), (1, -25), (1.6, 8)):
                    s = f.see(seen_at(far, side, floor=floor, light=light), FOCAL, BALL)
                    self.assertIsNotNone(s, (floor, light, far, side))
                    self.assertAlmostEqual(s[0], side, delta=1.5)
                    self.assertAlmostEqual(s[1] / far, 1, delta=.25)

    def test_a_pale_ball_with_a_highlight(self):
        """As in a photo: its upper side is nearly white, only a part of it has a strong color."""
        a = seen_at(.7, 5, floor=(190, 195, 200))
        ball = a[..., 0].astype(int) - a[..., 2] > 120
        a[ball] = np.stack([np.full((H, W), 238), 175 - .9 * (Y - 105), 150 - 1.6 * (Y - 105)], -1).clip(0, 255)[ball]
        side, far = f.see(a, FOCAL, BALL)
        self.assertAlmostEqual(side, 5, delta=1.5)
        self.assertAlmostEqual(far / .7, 1, delta=.25)

    def test_what_is_no_ball(self):
        self.assertIsNone(f.see(picture(), FOCAL))
        self.assertIsNone(f.see(picture(floor=WOOD, light=(1.1, .95, .7)), FOCAL))
        for color in ((200, 25, 20), (240, 205, 30), (30, 60, 200)):
            self.assertIsNone(f.see(picture(100, 130, 12, color), FOCAL), color)
        for part in (np.s_[100:112, 40:140], np.s_[60:180, 200:215], np.s_[100:120, 60:80]):          # long things and a square
            a = picture()
            a[part] = ORANGE
            self.assertIsNone(f.see(a, FOCAL), part)
        a = picture()
        a[((X - 200) / 7) ** 2 + ((Y - 125) / 20) ** 2 < 1] = ORANGE                            # a carrot that stands
        self.assertIsNone(f.see(a, FOCAL))

    def test_the_focal_length_comes_from_the_camera(self):
        """With a stand-in for picamera2. 62 and 66 degrees is what Raspberry Pi says about its Camera Modules 2 and 3."""
        for model, size, cell, high, view in (("imx219", (3280, 2464), 1120, 240, 62.2), ("imx708", (4608, 2592), 1400, 180, 66), ("imx708_wide", (4608, 2592), 1400, 180, 102)):
            c = unittest.mock.Mock(sensor_resolution=size, camera_properties={"Model": model, "UnitCellSize": (cell, cell)})
            c.capture_arrays.return_value = ["picture"], {"ScalerCrop": (0, 0, *size)}
            with unittest.mock.patch.dict(sys.modules, picamera2=types.SimpleNamespace(Picamera2=lambda: c)):
                a, focal = f.camera()()
            self.assertEqual((a, c.create_video_configuration.call_args.kwargs["main"]), ("picture", {"format": "BGR888", "size": (320, high)}))
            self.assertAlmostEqual(2 * math.degrees(math.atan(160 / focal)), view, delta=3.5)


class Deciding(unittest.TestCase):
    def test_it_turns_to_the_ball_walks_and_stops(self):
        self.assertEqual(f.decide((0, 2), 0), (1, 0))
        self.assertGreater(f.decide((40, 2), 0)[1], 0)
        self.assertEqual(f.decide((40, 2), 0)[0], 0)
        self.assertLess(f.decide((-15, 2), 0)[1], 0)
        self.assertEqual(f.decide((0, .41), 0), (0, 0))
        self.assertEqual((f.decide((0, .46), 0)[0] > 0, f.decide((0, .46), 0, still=True)), (True, (0, 0)))
        for side in range(-90, 91, 9):
            for far in (.1, .3, .5, 1, 9):
                forward, turn = f.decide((side, far), 0)
                self.assertTrue(0 <= forward <= 1 and -1 <= turn <= 1)

    def test_without_a_ball_it_stands_and_only_looks_around_when_asked_to(self):
        self.assertEqual(f.decide((0, 2), .9), (1, 0))
        for ago in (1.1, 5, 30):
            self.assertEqual(f.decide((-20, 2), ago), (0, 0))
        self.assertEqual(f.decide((0, .5), .4), (0, 0))
        self.assertEqual([f.decide((-20, 2), ago, True) for ago in (2, 5, 30)], [(0, 0), (0, -.5), (0, 0)])
        self.assertEqual(f.decide(None, 5, True), (0, .5))


class Over(Exception):
    pass


class Little:
    """A dog without legs on a flat floor, with a clock of its own and the rules of the board: a second of silence, Stop, and lying down when nobody asks for anything."""

    def __init__(self, ball, seconds, stop=None, hangs=None):
        self.t, self.x, self.y, self.way, self.want, self.heard, self.asked = 0.0, 0.0, 0.0, 0.0, (0, 0), 0.0, []
        self.ball, self.seconds, self.stop, self.hangs, self.stops, self.why, self.state = ball, seconds, stop, hangs, 2, "", "ready"
        self.monotonic = lambda: self.t

    def sleep(self, s):
        for _ in range(round(s / .02)):
            self.t += .02
            if any(self.want) and self.t - self.heard > 1:
                self.want, self.why, self.stops = (0, 0), "silence", self.stops + 1
            if self.stop and self.t > self.stop:
                self.want, self.stops, self.stop = (0, 0), self.stops + 1, None
            if self.state == "standing" and self.t - self.heard > 60:
                self.state, self.why = "ready", "idle"
            v, r = self.want
            self.way += math.radians(57 * r) * .02
            self.x, self.y = self.x + .25 * v * math.cos(self.way) * .02, self.y + .25 * v * math.sin(self.way) * .02
            if self.t > self.seconds:
                raise Over

    def there(self):
        """How far, and how many degrees to the left"""
        b = self.ball(self.t)
        return b and (math.hypot(b[0] - self.x, b[1] - self.y), math.degrees(math.remainder(math.atan2(b[1] - self.y, b[0] - self.x) - self.way, 2 * math.pi)))

    def look(self):
        p = self.there()
        a = seen_at(*p, seed=len(self.asked)) if p and abs(p[1]) < 50 else picture()
        self.sleep(1.5 if self.hangs and self.t > self.hangs else .08)
        self.hangs = None if self.hangs and self.t > self.hangs else self.hangs
        return a, FOCAL

    def ask(self, do, **more):
        if do == "state":
            return {"ok": True, "state": {"state": self.state, "stops": self.stops, "why": {"code": self.why, "say": ""}}}
        self.asked.append((self.t, do, more))
        if do == "stand":
            self.state, self.heard = "standing", self.t
        elif self.state != "standing":
            return {"ok": False, "code": "not_standing", "say": "It does not stand yet."}
        elif more["stops"] != self.stops:
            return {"ok": False, "code": "stopped", "say": "Stop was pressed."}
        else:
            self.want, self.heard, self.why = (more["forward"], more["turn"]), self.t, ""
        return {"ok": True}

    def go(self, **more):
        with unittest.mock.patch.object(f, "time", self), unittest.TestCase().assertRaises(Over):
            f.follow(self, self.look, BALL, **more)
        return self


class OnTheWay(unittest.TestCase):
    def arrives(self, d):
        far, side = d.there()
        self.assertEqual(d.want, (0, 0))
        self.assertAlmostEqual(far, .4, delta=.06)
        self.assertLess(abs(side), 11)

    def test_it_comes_to_the_ball(self):
        for at in ((1.5, 0), (1, .5), (.8, -.4)):
            self.arrives(Little(lambda t: at, 20).go())
        self.arrives(Little(lambda t: (-1, .3), 40).go(search=True))                           # behind it
        self.arrives(Little(lambda t: (.8 + .08 * min(t, 10), .04 * min(t, 10)), 30).go())     # it rolls away slowly

    def test_the_board_hears_from_it_often_enough_and_not_all_the_time(self):
        d = Little(lambda t: (1.5, 0), 40).go()
        drives = [(t, m) for t, do, m in d.asked if do == "drive"]
        self.assertTrue(all(set(m) == {"forward", "turn", "stops"} for _, m in drives))
        self.assertLess(max(b[0] - a[0] for a, b in zip(drives, drives[1:])), .25)
        self.assertLess(drives[-1][0], 10, "a dog that stands gets no messages, so that it can lie down")

    def test_the_ball_is_gone(self):
        d = Little(lambda t: (2, 0) if t < 3 else None, 12).go()
        self.assertEqual(d.want, (0, 0))
        self.assertTrue(.5 < d.x < 1.1, d.x)
        d = Little(lambda t: (1.6, .3) if t < 3 or t > 80 else None, 110).go()                 # it had lain down, and gets up again
        self.assertEqual([do for _, do, _ in d.asked].count("stand"), 2)
        self.arrives(d)

    def test_a_late_message_does_not_end_it_and_stop_does(self):
        self.arrives(Little(lambda t: (1.5, 0), 25, hangs=3).go())
        d = Little(lambda t: (2, 0), 25, stop=3)
        with unittest.mock.patch.object(f, "time", d), self.assertRaisesRegex(SystemExit, "Stop was pressed"):
            f.follow(d, d.look, BALL)
        self.assertEqual((d.want, round(d.t)), ((0, 0), 3))

    def test_stop_counts_while_it_lies_too(self):
        d = Little(lambda t: (1.6, .3) if t < 3 or t > 80 else None, 110, stop=75)
        with unittest.mock.patch.object(f, "time", d), self.assertRaises(SystemExit):
            f.follow(d, d.look, BALL)
        self.assertEqual(d.state, "ready")

    def test_a_stop_before_the_first_step_counts(self):
        states = iter(({"state": "rising", "stops": 2}, {"state": "standing", "stops": 3}))
        dog = types.SimpleNamespace(ask=lambda do: {"ok": True, "state": next(states) if do == "state" else {}})
        with unittest.mock.patch.object(f.time, "sleep"):
            self.assertEqual(f.stand(dog), 2)

    def test_the_camera_hangs_and_then_the_ball_is_gone(self):
        d = Little(lambda t: (2, 0) if t < 3 else None, 12, hangs=3).go()
        self.assertEqual({(m["forward"], m["turn"]) for t, do, m in d.asked if do == "drive" and t > 4}, {(0, 0)})


if __name__ == "__main__":
    unittest.main()
