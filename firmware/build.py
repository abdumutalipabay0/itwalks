#!/usr/bin/env python3
"""Builds the ready-made program for every chip. Needs arduino-cli; it fetches the ESP32 core itself, once (about 5 GB).

    python firmware/build.py pages            pages/ into itwalks/pages.h: do this after every change of a page
    python firmware/build.py sim              the program for the browser, sim/core.js, that sim/board.js plays with. Needs Zig 0.17.1: do this after every change of brain.cpp
    python firmware/build.py site             what web/flash.html needs: the finished program out of build/, and robot.js. Do this after the next line, for every release
    python firmware/build.py [chip ...]       and then the program: esp32 esp32s3 esp32s2 esp32c3. Without a name: all four
    python firmware/build.py --cli PATH ...   an arduino-cli that is not in the PATH
What comes out lies in firmware/build/: the parts of each chip, manifest.json for the page that flashes them, and one file a chip to flash by hand at address 0."""
import argparse
import base64
import gzip
import hashlib
import json
import mimetypes
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CORE = "3.3.13"                    # of Espressif's Arduino core. One version, so that everybody builds the same
INDEX = "https://espressif.github.io/arduino-esp32/package_esp32_index.json"
# chip: its name, where its bootloader lies, and the board of the core. The slow and simple flash mode, and 4 MB: that runs on every module
CHIPS = {"esp32": ("ESP32", 0x1000, "esp32:esp32:esp32:FlashMode=dio,FlashFreq=40,PartitionScheme=custom"),
         "esp32s3": ("ESP32-S3", 0, "esp32:esp32:esp32s3:FlashMode=dio,CDCOnBoot=cdc,PartitionScheme=custom"),
         "esp32s2": ("ESP32-S2", 0x1000, "esp32:esp32:esp32s2:FlashMode=dio,CDCOnBoot=cdc,PartitionScheme=custom"),
         "esp32c3": ("ESP32-C3", 0, "esp32:esp32:esp32c3:FlashMode=dio,CDCOnBoot=cdc,PartitionScheme=custom")}
KIND = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webp": "image/webp"}


def words(line):
    """A command with what belongs to it, in quotes: "python -m ziglang"."""
    return shlex.split(line, posix=os.name != "nt")


def together(index):
    """A page with its style, its fonts and its modules in one file: a phone gets all of it in one go, however bad the WiFi of the board is. -> its bytes, and the files that are in it"""
    folder, used, made = index.parent, {index}, []

    def style(m):
        f = folder / m[1]
        used.add(f)
        def data(u):
            g = f.parent / u[1]
            used.add(g)
            return f"url(data:{KIND[g.suffix]};base64,{base64.b64encode(g.read_bytes()).decode()})"
        return "<style>" + re.sub(r"url\(([^)]+)\)", data, f.read_text(encoding="utf-8")) + "</style>"

    def module(name):                                       # each in a scope of its own, the ones it imports first
        f = folder / name
        if f in used:
            return
        used.add(f)
        text = f.read_text(encoding="utf-8")
        for m in re.finditer(r"^import \{[^}]*\} from '\./([^']+)'", text, re.M):
            module(m[1])
        text = re.sub(r"^import \{([^}]*)\} from '\./([^'.]+)\.js'", r"const {\1} = from_\2", text, flags=re.M)
        gives = re.findall(r"^export (?:const|function|class) (\w+)", text, re.M)
        text = re.sub(r"^export (?=const|function|class)", "", text, flags=re.M)
        text = re.sub(r"^\s*(//.*|/\*\*?[^*]*\*/)$\n", "", text, flags=re.M)               # whole lines of words are for people
        made.append(f"const from_{f.stem} = (() => {{\n{text}\nreturn {{{', '.join(gives)}}}\n}})();")

    def script(m):
        module(m[1])
        return "<script type=\"module\">\n" + "\n".join(made).replace("</script", "<\\/script") + "\n</script>"
    text = index.read_text(encoding="utf-8")
    text = re.sub(r'<link rel="stylesheet" href="([^"]+)">', style, text)
    text = re.sub(r'<script type="module" src="([^"]+)"></script>', script, text)
    return text.encode(), used


def pages(folder=HERE / "pages", to=HERE / "itwalks/pages.h"):
    """What the board shows, as numbers in the program. index.html is / and holds its style, fonts and scripts; any other file goes beside it. -> bytes in all"""
    rows, data, total = [], [], 0
    index, inside = together(Path(folder) / "index.html")
    for f in sorted(p for p in Path(folder).rglob("*") if p.is_file() and not p.name.startswith(".") and p.suffix not in (".md", ".txt") and p not in inside - {Path(folder) / "index.html"}):
        path = "/" + f.relative_to(folder).as_posix()
        raw = gzip.compress(index if path == "/index.html" else f.read_bytes(), 9, mtime=0)
        raw = raw[:9] + b"\xff" + raw[10:]                      # the byte that names the system: the same file everywhere
        name = "PAGE_" + re.sub(r"\W", "_", path[1:])
        data.append(f"static const uint8_t {name}[] = {{{','.join(map(str, raw))}}};\n")
        rows.append(f'  {{"{"/" if path == "/index.html" else path}", "{KIND.get(f.suffix) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"}", {name}, sizeof({name})}},\n')
        total += len(raw)
    text = ("// Written by firmware/build.py out of firmware/pages/. Do not change it here.\n#pragma once\n#include <stdint.h>\nstruct Page { const char *path, *kind; const uint8_t *data; int size; };\n"
            + "".join(data) + "static const Page PAGES[] = {\n" + "".join(rows) + "};\n")
    if not to.is_file() or to.read_text(encoding="utf-8") != text:
        to.write_bytes(text.encode())
    return total


def sources():
    """What the program for the browser was made of, as one number. tests/test_firmware.py asks whether it is still the same."""
    files = [HERE / "sim/sim.cpp", *(HERE / "itwalks" / f for f in ("brain.cpp", "brain.h", "hardware.h", "json.h", "servos.h", "walk.h"))]
    return hashlib.sha256(b"".join(f.read_bytes().replace(b"\r\n", b"\n") for f in files)).hexdigest()


def program():
    """The whole program as one number: is what lies in web/flash/firmware/ made of these files?"""
    return hashlib.sha256(b"".join(f.name.encode() + f.read_bytes().replace(b"\r\n", b"\n") for f in sorted((HERE / "itwalks").iterdir()) if f.is_file() and not f.name.startswith("."))).hexdigest()


def site(out, to=HERE.parent / "web/flash"):
    """The page that flashes and the page on the board draw the robot with the same robot.js. The program lies beside the page: a browser may not load it from a release."""
    (to / "robot.js").write_bytes((HERE / "pages/robot.js").read_bytes())
    if not (out / "manifest.json").is_file():
        return print(f"robot.js. No program in {out}: build it first, then once more")
    if json.loads((out / "manifest.json").read_text(encoding="utf-8")).get("source") != program():
        sys.exit(f"the program in {out} is older than its source: build it first")
    shutil.rmtree(to / "firmware", ignore_errors=True)
    shutil.copytree(out, to / "firmware", ignore=shutil.ignore_patterns("itwalks-*.bin", "SHA256SUMS"))
    print(f"{to / 'firmware'}: {sum(f.stat().st_size for f in (to / 'firmware').rglob('*') if f.is_file()) / 2 ** 20:.1f} MB")


def sim(zig):
    with tempfile.TemporaryDirectory() as t:
        subprocess.run([*zig, "c++", "-target", "wasm32-wasi", "-mexec-model=reactor", "-std=c++17", "-Oz", "-fno-exceptions", "-fno-rtti", "-s", str(HERE / "sim/sim.cpp"), str(HERE / "itwalks/brain.cpp"), "-o", t + "/core.wasm"], check=True)
        raw = gzip.compress(Path(t, "core.wasm").read_bytes(), 9, mtime=0)
    (HERE / "sim/core.js").write_bytes(f"// Written by firmware/build.py sim out of itwalks/brain.cpp and sim.cpp. Do not change it here. {sources()}\nexport default '{base64.b64encode(raw).decode()}';\n".encode())
    return len(raw)


def version():
    return re.search(r'#define VERSION "(.*?)"', (HERE / "itwalks/brain.h").read_text(encoding="utf-8"))[1]


def second_boot(cli):
    """The little file of the core that says which of the two places for the program is the right one."""
    data = json.loads(subprocess.run([*cli, "config", "get", "directories.data", "--json"], capture_output=True, text=True, check=True).stdout)
    return Path(data) / f"packages/esp32/hardware/esp32/{CORE}/tools/partitions/boot_app0.bin"


def build(cli, chips, out, work):
    run = lambda *a, **k: subprocess.run([*cli, *a], check=True, **k)
    have = subprocess.run([*cli, "core", "list", "--json"], capture_output=True, text=True).stdout
    if not re.search(rf'"installed_version": *"{re.escape(CORE)}"', have):
        run("core", "update-index", "--additional-urls", INDEX)
        run("core", "install", f"esp32:esp32@{CORE}", "--additional-urls", INDEX)
    boot_app = second_boot(cli)
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    sizes, builds = {}, []
    for chip in chips:
        name, start, board = CHIPS[chip]
        made = Path(work, chip)
        run("compile", "--fqbn", board, "--build-path", str(made), "--warnings", "default", "--jobs", str(min(4, os.cpu_count() or 1)), "--build-property", "compiler.cpp.extra_flags=-std=gnu++17", str(HERE / "itwalks"))
        parts = [(start, made / "itwalks.ino.bootloader.bin"), (0x8000, made / "itwalks.ino.partitions.bin"), (0xE000, boot_app), (0x10000, made / "itwalks.ino.bin")]
        folder = out / chip
        folder.mkdir()
        whole = bytearray()
        for at, f in parts:
            raw = f.read_bytes()
            (folder / {start: "bootloader.bin", 0x8000: "partitions.bin", 0xE000: "boot_app0.bin", 0x10000: "itwalks.bin"}[at]).write_bytes(raw)
            whole += b"\xff" * (at - len(whole)) + raw
        (out / f"itwalks-{version()}-{chip}.bin").write_bytes(whole)              # one file for address 0. It forgets what the board had learned about its radio, and nothing else
        sizes[chip] = len(parts[-1][1].read_bytes())
        builds.append({"chipFamily": name, "parts": [{"path": f"{chip}/{n}", "offset": at} for at, n in ((start, "bootloader.bin"), (0x8000, "partitions.bin"), (0xE000, "boot_app0.bin"), (0x10000, "itwalks.bin"))]})
    (out / "manifest.json").write_text(json.dumps({"name": "itwalks", "version": version(), "source": program(), "builds": builds}, indent=1) + "\n", encoding="utf-8")       # the form of ESP Web Tools
    (out / "SHA256SUMS").write_text("".join(f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.relative_to(out).as_posix()}\n" for f in sorted(out.rglob("*.bin"))), encoding="utf-8")
    shutil.copy(HERE / "LICENSES.md", out / "LICENSES.md")
    shutil.copytree(HERE / "licenses", out / "licenses")
    shutil.copy(HERE.parent / "LICENSE", out / "licenses/itwalks.txt")
    for chip, n in sizes.items():
        print(f"{chip:8} {n / 1024:7.0f} KB of 1536")


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("what", nargs="*", help="pages, sim, site, or the chips")
    a.add_argument("--cli", type=words, default=["arduino-cli"])
    a.add_argument("--zig", type=words, default=["zig"])
    a.add_argument("--out", type=Path, default=HERE / "build")
    a.add_argument("--work", type=Path, default=HERE / "build-work")
    a = a.parse_args()
    if set(a.what) - {"pages", "sim", "site", *CHIPS}:
        sys.exit(f"not known: {', '.join(set(a.what) - {'pages', 'sim', 'site', *CHIPS})}")
    print(f"pages {pages() / 1024:.1f} KB")
    if "sim" in a.what:
        print(f"the program for the browser {sim(a.zig) / 1024:.1f} KB")
    if not a.what or set(a.what) & set(CHIPS):
        build(a.cli, [c for c in CHIPS if c in a.what] or list(CHIPS), a.out, a.work)
    if "site" in a.what:
        site(a.out)
