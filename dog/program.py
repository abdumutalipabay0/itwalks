"""Puts a new walk into the project: the walk itself into walk/, and the program for the board, with what the drawing knows about this dog, into arduino/.

    python program.py FOLDER [SERVO=MG996R]        FOLDER: what `itwalks.py walk robot.xml ... -o FOLDER` wrote

What the drawing knows: which way each servo sits, so that no joint runs backwards; how far each horn is turned; the resistors for the battery. The dog never stands up by itself, but it lies down by itself: a standing dog heats its knees as much as a walking one.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "skills/itwalks/scripts")]
import dog as d  # noqa: E402

TOOL = os.environ.get("ITWALKS") or HERE.parent / "skills/itwalks/scripts/itwalks.py"         # change.py names the one that it uses
POWER = f"3S LiPo 2200 mAh 50C, {'three' if d.SERVO in ('DS3218', 'DS3225') else 'two'} 6 V 10 A BEC"


def adapt(text, board):
    def swap(old, new, times=1):
        nonlocal text
        assert text.count(old) == times, f"the program of itwalks has changed, not found: {old}"
        text = text.replace(old, new)
    names = re.search(r'NAMES\[\] PROGMEM = "([^"]*)"', text)[1].split()
    way = d.directions()
    signs = ", ".join(("" if way[n] > 0 else "-") + "LONGER_PULSE" for n in names)
    angles = d.horn_angles()
    swap("//\n// FIRST RUN:", f"""// The horns, turned from the corners of a square, seen from above with the long end of the servo to the left, as on the jig: ROLL 0, HIP L {angles['HIP L']:+.0f}, HIP R {angles['HIP R']:+.0f}, KNEE L {angles['KNEE L']:+.0f}, KNEE R {angles['KNEE R']:+.0f} degrees, counterclockwise.
//
// FIRST RUN:""")
    text, n = re.subn(r"//      Once a setup is saved, the robot does this by itself when it gets power\.", "//      It never does this by itself, only when you ask. If you want that: STAND_ALONE below.", text)
    assert n == 1, "the help text about standing up has changed"
    text, n = re.subn(r"\nSetup cal = \{(\d+)u, \{[^}]*\},\n", f"""
const bool STAND_ALONE = false;    // true: once a setup is saved, the dog stands up as soon as it gets power. Then: floor, legs free, hands away
#define LONGER_PULSE 1             // a longer pulse turns the shaft counterclockwise, seen from its end. Your first servo goes the wrong way in the test (t)? Then all do: write -1
const int8_t WAY[N] = {{{signs}}};      // from the drawing: how each servo sits
Setup cal = {{\\1u, {{{signs}}},
""", text)
    assert n == 1, "the line with the setup has changed"
    swap("cal.dir[i] = 1; cal.trim[i] = 0;", "cal.dir[i] = WAY[i]; cal.trim[i] = 0;")
    swap("  if (ready) standUp();\n", '  if (ready && STAND_ALONE) standUp();\n  else if (ready) say("Servos are off. g: get up, c: setup");\n')
    pin = 34 if board == "pins" else 33                                     # 33, as in the wiring and in the ready-made program; without a servo board a servo hangs there
    swap("BATTERY_PIN = 34. -1", f"BATTERY_PIN = {pin}. -1")
    swap("const int BATTERY_PIN = -1;", f"const int BATTERY_PIN = {pin};        // {'as in the wiring of the dog. No resistors there?' if pin == 33 else 'no resistors there?'} Write -1")
    swap('say("Setup. All joints in the middle.");', f'say("Setup. All joints in the middle. Horns as on the jig: ROLL 0, HIP L {angles["HIP L"]:+.0f}, HIP R {angles["HIP R"]:+.0f}, KNEE L {angles["KNEE L"]:+.0f}, KNEE R {angles["KNEE R"]:+.0f} degrees.");')
    # lie down: a new letter, after a minute without a command, and on a low battery
    swap("//   o  all servos off, at any time\n", """//   l  lie down: slowly, then all servos off. By itself after a minute without a command (REST_AFTER) and on a low battery: standing heats the knees as much as walking
//   o  all servos off, at any time. A standing dog falls down then: rather l
""")
    swap("After 6 s it waits for a command.", "After 6 s it waits for a command.\n//      Hold the dog by its body until all legs are folded, its feet just off the floor, then set it down.")
    swap("const int SERVO_PAUSE", f"const unsigned long REST_AFTER = {1000 * d.REST:.0f};   // ms without a command until it lies down; 0 = never\nconst int SERVO_PAUSE")
    swap("enum { LIMP, STANDING, SETTING, STARTING };", "enum { LIMP, STANDING, SETTING, STARTING, LYING };")
    swap("bool walked = false, low = false;", "bool walked = false, low = false, toBed = false;     // toBed: it lies down as soon as it stands still")
    swap("unsigned long heard = 0,", "unsigned long idle = 0, heard = 0,")
    swap("  walked = low = false;\n", "  walked = low = toBed = false;\n")
    swap("(after == STANDING ? table(&HOME_[i]) * UNIT : 0) - was[i]", "(after == STANDING ? table(&HOME_[i]) * UNIT : after == LYING ? table(&FIRST_[i]) * UNIT : 0) - was[i]")
    swap("  mode = after;\n", '  if (after == LYING) { letGo(); say("It lies. Servos are off. g: get up, c: setup"); return; }\n  mode = after; idle = millis();\n')
    swap("  if (mode == STARTING) return;     // one thing after the other\n", "  if (mode == STARTING) return;     // one thing after the other\n  idle = millis();\n  if (c == 'l') { if (mode == STANDING) { halt(); toBed = true; } return; }\n")
    swap('low = true; halt(); say("Battery low: stopped. Charge it.");', 'low = toBed = true; halt(); say("Battery low: it lies down. Charge it.");')
    swap("  if (STOP_AFTER && want[3]", """  if (want[3]) { idle = millis(); toBed = false; }
  if (REST_AFTER && millis() - idle > REST_AFTER) toBed = true;
  if (toBed && now_[3] < 0.01) { toBed = false; slowlyTo(LYING); return; }
  if (STOP_AFTER && want[3]""")
    # the volts of the battery, as the chip corrects them itself
    swap("const int N = 12;\n", """float batteryVolts() {
#if defined(ESP32)
  return analogReadMilliVolts(BATTERY_PIN) / 1000.0 * DIVIDER;       // corrected with what the factory measured: the raw number of this chip is not a straight line
#else
  return analogRead(BATTERY_PIN) * ADC_STEP * DIVIDER;
#endif
}

const int N = 12;
""")
    swap("float v = analogRead(BATTERY_PIN) * ADC_STEP * DIVIDER;", "float v = batteryVolts();")
    if "phone.tell(" in text:
        swap("BATTERY_PIN < 0 ? 0 : analogRead(BATTERY_PIN) * ADC_STEP * DIVIDER);", "BATTERY_PIN < 0 ? 0 : batteryVolts());")
        swap("mode == STARTING ? 'u'", "mode == STARTING ? after == LYING ? 'l' : 'u'")
    swap('degrees."); show(pick); }', """degrees."); show(pick);
    if (BATTERY_PIN >= 0) { REMOTE.print(F("Battery ")); REMOTE.print((long)(batteryVolts() * 1000)); REMOTE.println(F(" mV. Your multimeter says something else? Correct DIVIDER.")); } }""")
    text = re.sub(r'WIFI_PASSWORD\[\] = "[^"]*"', 'WIFI_PASSWORD[] = "write-your-own"', text)
    return text


def page(text):
    """The page on the phone gets a button for it."""
    for old, new in (('strchr("goc", c)', 'strchr("gocl", c)'), ("<div id=drive class=two><button data-k=g>Stand up</button>", '<div id=drive class=two style="grid-template-columns:repeat(3,1fr)"><button data-k=g>Stand up</button><button data-k=l>Lie down</button>'),
                     ("u:'Gets up slowly',", "u:'Gets up slowly',l:'Lies down slowly',"), ("b:'Battery low: charge it'", "b:'Battery low: it lies down'")):
        assert text.count(old) == 1, f"the phone page of itwalks has changed, not found: {old}"
        text = text.replace(old, new)
    return text


def main(folder, say=print):
    folder, home = Path(folder), d.HOME
    walk = home / "walk"
    if folder.resolve() != walk.resolve():
        shutil.rmtree(walk, ignore_errors=True)
        walk.mkdir(parents=True)
        for name in ("controller.py", "gait.json", "report.md", "result.json", "robot.html", "robot.xml"):
            shutil.copy(folder / name, walk / name)
    x = walk / "robot.xml"
    x.write_text(re.sub(r'meshdir="[^"]*"', 'meshdir="../mesh"', x.read_text()))
    r = walk / "report.md"
    says = r.read_text().replace("| Learned in | 0 s, 0 walks tried |", "| Learned | by itwalks, then made softer for the knees with `gentle.py` |").replace("- `parts.md`: what", "- `../parts.md`: what")
    r.write_text(re.sub(r"\n- `arduino/[^`]*`", "\n- `../arduino/`", says))
    shutil.rmtree(home / "arduino", ignore_errors=True)
    for board in ("pca9685", "pins"):
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run([sys.executable, str(TOOL), "sketch", str(home / "robot.xml"), str(walk / "gait.json"), "--servo", d.SERVO, "--board", board, "--phone", "--power", POWER, "--only-ino", "-o", tmp], check=True, stdout=subprocess.DEVNULL)
            for ino in (Path(tmp) / "arduino").glob("*/*.ino"):
                ino.write_text(adapt(ino.read_text(encoding="utf-8"), board), encoding="utf-8")
                phone = ino.parent / "phone.h"
                phone.write_text(page(phone.read_text(encoding="utf-8")), encoding="utf-8")
                shutil.copytree(ino.parent, home / "arduino" / board / ino.parent.name)
                say(f"arduino/{board}/{ino.parent.name}/{ino.name}")


if __name__ == "__main__":
    words = [w for w in sys.argv[1:] if "=" not in w]
    if len(words) != 1:
        sys.exit(__doc__)
    main(words[0])
