"""The dog follows an orange ball by itself. The camera in its nose looks for the ball, the dog turns to it, walks to it and stops about 40 cm in front of it.

    python3 follow_ball.py                    on the Raspberry Pi that the dog carries, with the USB cable to the ESP32
    python3 follow_ball.py 192.168.4.1        without the cable: the Pi is in the WiFi of the dog, and this is the address of the dog
    python3 follow_ball.py --search           if the dog sees no ball for four seconds, it turns around slowly and looks for one
    python3 follow_ball.py --ball 40          the ball is 40 mm wide, like one for table tennis. Without this it counts with 65 mm

It needs only what Raspberry Pi OS has: Python, numpy and picamera2. Keep pi_drive.py in the same folder, and stop it first: only one program can have the camera.
The camera sees a ball of 65 mm from about 2.5 meters, one of 40 mm from about 1.5. Put the dog on the floor, away from stairs, because it stands up by itself and walks after the ball. When it has stood still for a minute it lies down, and when the ball rolls away it gets up again. Ctrl+C: it lies down. Stop on the phone ends the program too.
see() finds the ball in a picture, decide() says how to walk. For another color or another distance, change the numbers there.
All messages that the dog understands are in firmware/PROTOCOL.md of itwalks. This program was tried in simulation: with the walk of this dog, and with the pictures that its camera would see.
"""
import argparse
import json
import math
import time
import urllib.request

import numpy as np

from pi_drive import Dog

NEAR = .40                      # meters from the camera to the ball, along the floor


def see(picture, focal, ball=.065):
    """picture: rows x columns x (red, green, blue). focal: focal length of the camera in pixels. ball: how wide it is, in meters.
    -> (degrees to the left, meters along the floor), or None if there is no ball."""
    r, g, b = (picture[..., k].astype(float) for k in range(3))
    r, b = r * min(1, g.mean() / (r.mean() + 1)) ** .5, b * max(1, g.mean() / (b.mean() + 1)) ** .5            # a wooden floor and a warm lamp make the whole picture a little orange: half of that comes off
    h, w = r.shape
    orange = (r > 30) & (g - b > .15 * (r - b)) & (g - b < .75 * (r - b))
    seen = None
    for pure in .85, .7, .55, .4:                               # first only strong colors, then paler ones too
        good = orange & (r - b > pure * r)
        cells = good[:h // 4 * 4, :w // 4 * 4].reshape(h // 4, 4, w // 4, 4).sum((1, 3))
        left, heaps = set(zip(*(k.tolist() for k in np.nonzero(cells > 3)))), []
        while left:                                             # cells that touch each other are one thing
            edge, heap = [left.pop()], []
            while edge:
                heap.append(edge.pop())
                more = {(heap[-1][0] + i, heap[-1][1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1)} & left
                left -= more
                edge += more
            heaps.append(heap)
        for heap in sorted(heaps, key=len, reverse=True):       # the largest thing that is round. If one was found, with these paler colors more of it shows
            (top, start), (low, end) = np.maximum(np.min(heap, 0) * 4 - 4, 0), np.max(heap, 0) * 4 + 8                        # its place, with a little room around it
            rows, columns = (np.flatnonzero(s > s.max() / 5) for s in (good[top:low, start:end].sum(k) for k in (1, 0)))
            high, wide = np.ptp(rows) + 1, np.ptp(columns) + 1
            full = good[top + rows[0]:, start + columns[0]:][:high, :wide].mean()                      # a circle fills 0.79 of its square
            whole = start and top and end < w and high < 1.4 * wide and (low >= h or wide < 1.4 * high)         # only the lower edge of the picture may cut something off: then the ball is near
            same = not seen or start <= seen[0] < end and top <= seen[1] < low
            if whole and same and 5 <= min(high, wide) and max(high, wide) < w / 3 and .5 < full < .95:
                if low >= h and high < wide / 2:                # one sees less than half of it: how wide is the whole ball?
                    wide = high + wide ** 2 / high / 4
                seen = start + (columns[0] + columns[-1] + 1) / 2, top + rows[0], wide
                break
    if not seen:
        return None
    x, wide = seen[0] - w / 2, seen[2]
    return math.degrees(math.atan2(-x, focal)), float(focal * ball / wide * (1 + (x / focal) ** 2))


def decide(ball, ago, search=False, still=False):
    """ball: what see() saw last, ago: how many seconds ago. still: the dog stands now, so small things do not make it start.
    -> (forward, turn) for `drive`, each from -1 to 1. (0, 0): it stands still."""
    if not ball or ago > (1 if ball[1] > .8 else .3):           # a near ball that is gone lies under its nose already
        return (0, math.copysign(.5, ball[0] if ball else 1)) if search and 4 < ago < 20 else (0, 0)
    side, far = ball
    turn = max(-1, min(1, side / 50)) if abs(side) > (10 if still else 4) else 0
    forward = max(.4, min(1, (far - NEAR) / .3)) if far > NEAR + (.1 if still else .03) and abs(side) < 25 else 0
    return round(forward, 2), round(turn, 2)


class OverWiFi:
    def __init__(self, address):
        self.to = f"http://{address}/do"

    def ask(self, **message):
        try:
            with urllib.request.urlopen(self.to, json.dumps(message).encode(), 2) as r:
                return json.load(r)
        except (OSError, ValueError):
            return {"ok": False, "say": "The dog does not answer. Is the Raspberry Pi in its WiFi, and is the address right?"}


def stand(dog):
    """Waits until it stands -> `stops`, the number that goes back with every drive"""
    a, stops = dog.ask(do="stand"), None
    for _ in range(40 if a["ok"] else 0):
        s = dog.ask(do="state").get("state", {})
        stops = s.get("stops") if stops is None else stops      # the first one: then a Stop while it gets up counts too
        if s.get("state") == "standing":
            return stops
        time.sleep(.5)
    raise SystemExit(a.get("say", "It does not stand up. The page on the phone says why."))


def follow(dog, look, ball=.065, search=False):
    """look() -> a picture and the focal length in pixels"""
    stops, seen, last, was = stand(dog), None, time.monotonic(), (0, 0)
    while True:
        new, now = see(*look(), ball), time.monotonic()         # in this order: look() may have waited for the camera
        seen, last = (new, now) if new else (seen, last)
        way = decide(seen, now - last, search, was == (0, 0))
        if any(way) or any(was):                                # (0, 0) goes out only once: a dog that hears nothing for a minute lies down, so its servos stay cool
            a = dog.ask(do="drive", forward=way[0], turn=way[1], stops=stops)
            if not a["ok"]:
                s = dog.ask(do="state").get("state", {})
                why = s.get("why", {}).get("code")
                if why == "idle" and s["stops"] == stops:       # it had lain down, and now there is a ball
                    stops = stand(dog)
                elif why == "silence" and s["stops"] == stops + 1:                             # a message came too late. Any other number means that somebody pressed Stop
                    stops += 1
                elif not s or "code" in a:
                    raise SystemExit(a["say"])
        was = way
        time.sleep(.1)


def camera():
    from picamera2 import Picamera2
    c = Picamera2()
    w, h = c.sensor_resolution
    c.configure(c.create_video_configuration(main={"format": "BGR888", "size": (320, 320 * h // w // 2 * 2)}, raw={"size": (w // 2, h // 2)}))        # BGR888 comes as red, green, blue. raw: a mode of the sensor that shows all that the lens sees
    c.start()
    about = c.camera_properties
    lens = 2.75 if "wide" in about["Model"] else 4.74 if "imx708" in about["Model"] else 3.04                                 # millimeters: Camera Module 3 Wide, 3, 2

    def look():
        (picture,), now = c.capture_arrays(["main"])
        return picture, 320 * lens / (now["ScalerCrop"][2] * about["UnitCellSize"][0] * 1e-6)
    return look


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("address", nargs="?", help="of the dog, for WiFi. Without it: the USB cable")
    p.add_argument("--search", action="store_true", help="turn around and look for the ball")
    p.add_argument("--ball", type=float, default=65, help="how wide the ball is, in mm")
    a = p.parse_args()
    look, dog = camera(), OverWiFi(a.address) if a.address else Dog()
    try:
        follow(dog, look, a.ball / 1000, a.search)
    except KeyboardInterrupt:
        while dog.ask(do="rest").get("code") == "not_standing":                                 # it is still getting up
            time.sleep(.5)
