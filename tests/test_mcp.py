"""`itwalks.py mcp`: a small client of our own talks to it, old and new clients, long jobs, clients that give up. Run: python tests/test_mcp.py     (about 20 s)"""
import base64
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import unittest.mock
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from tool import w  # noqa: E402

SCRIPT = ROOT / "skills/itwalks/scripts/itwalks.py"
NEW = "2026-07-28"
META = {"io.modelcontextprotocol/protocolVersion": NEW, "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": {"name": "test", "version": "1"}}


class Client:
    """What Claude Desktop or Cursor do: start it, one message in each line."""

    def __init__(self, folder, *more):
        self.p = subprocess.Popen([sys.executable, "-B", str(SCRIPT), "mcp", "--folder", str(folder), *more], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.n, self.notes = 0, []

    def write(self, raw):
        self.p.stdin.write(raw)
        self.p.stdin.flush()

    def read(self):
        line = self.p.stdout.readline()
        assert line, self.p.stderr.read().decode()
        m = json.loads(line)
        assert m["jsonrpc"] == "2.0", m
        return m

    def ask(self, method, meta=META, **params):
        self.n += 1
        if meta:
            params["_meta"] = {**meta, **params.get("_meta", {})}
        self.write(json.dumps(dict(jsonrpc="2.0", id=self.n, method=method, params=params)).encode() + b"\n")
        while (m := self.read()).get("method"):
            self.notes.append(m)
        assert m["id"] == self.n, m
        return m

    def call(self, name, meta=META, **takes):
        r = self.ask("tools/call", meta, name=name, arguments=takes)["result"]
        return r["isError"], "\n".join(c["text"] for c in r["content"] if c["type"] == "text"), r

    def close(self):
        self.p.stdin.close()
        code = self.p.wait(10)
        self.p.stdout.close()
        self.p.stderr.close()
        return code


class Talk(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        t = tempfile.TemporaryDirectory(ignore_cleanup_errors=os.name == "nt")     # there a job that still runs holds its log
        cls.addClassCleanup(t.cleanup)
        cls.at = Path(t.name).resolve()
        cls.c = Client(cls.at)
        cls.addClassCleanup(lambda: cls.c.p.poll() is None and cls.c.close())

    def test_a_new_client(self):
        r = self.c.ask("server/discover")["result"]
        self.assertEqual((r["resultType"], r["supportedVersions"][0], r["capabilities"]), ("complete", NEW, {"tools": {}}))
        self.assertEqual(r["_meta"]["io.modelcontextprotocol/serverInfo"], {"name": "itwalks", "title": "itwalks", "version": w.__version__})
        self.assertIn("one leg first", r["instructions"])
        r = self.c.ask("tools/list")["result"]
        self.assertEqual((r["resultType"], r["cacheScope"]), ("complete", "public"))
        self.assertGreater(r["ttlMs"], 0)
        e = self.c.ask("tools/list", {**META, "io.modelcontextprotocol/protocolVersion": "1900-01-01"})["error"]
        self.assertEqual((e["code"], e["data"]["requested"]), (-32022, "1900-01-01"))
        self.assertIn(NEW, e["data"]["supported"])

    def test_the_older_clients(self):
        for version in ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"):
            c = Client(self.at)
            r = c.ask("initialize", None, protocolVersion=version, capabilities={}, clientInfo=dict(name="old", version="1"))["result"]
            self.assertEqual((r["protocolVersion"], r["capabilities"], r["serverInfo"]["name"]), (version, {"tools": {}}, "itwalks"))
            c.write(b'{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
            self.assertEqual(c.ask("ping", None)["result"], {})
            r = c.ask("tools/list", None)["result"]
            self.assertEqual((set(r), len(r["tools"])), ({"tools"}, 7))
            self.assertEqual(c.close(), 0)
        c = Client(self.at)                                                       # one that asks for what we do not know gets the newest of its kind
        self.assertEqual(c.ask("initialize", None, protocolVersion="2099-01-01", capabilities={})["result"]["protocolVersion"], "2025-11-25")
        c.close()

    def test_the_tools_describe_themselves(self):
        tools = {t["name"]: t for t in self.c.ask("tools/list")["result"]["tools"]}
        self.assertEqual(list(tools), ["make_dog", "change_dog", "rebuild_dog", "look", "check_robot", "walk_robot", "exam"])
        self.assertEqual([n for n, t in tools.items() if t["annotations"]["readOnlyHint"]], ["check_robot"], "look runs the drawing and leaves pictures")
        for t in tools.values():
            s = t["inputSchema"]
            self.assertEqual((s["type"], s["additionalProperties"]), ("object", False))
            self.assertLessEqual(set(s["required"]), set(s["properties"]))
            for k, p in s["properties"].items():
                self.assertTrue(p["description"], f"{t['name']} {k}")
            takes = getattr(w.Server, t["name"]).__code__
            self.assertLessEqual(set(s["properties"]), set(takes.co_varnames[:takes.co_argcount]), t["name"])
        have = tools["change_dog"]["inputSchema"]["properties"]["numbers"]["properties"]
        self.assertEqual(list(have), list(w.NUMBERS))
        self.assertEqual((have["L1"]["minimum"], have["L1"]["maximum"]), w.NUMBERS["L1"][:2])

    def test_a_dog_from_question_to_numbers(self):
        wrong, text, r = self.c.call("make_dog", servo="MG 996R", folder="rex")
        self.assertFalse(wrong, text)
        self.assertEqual(r["resultType"], "complete")
        self.assertTrue((self.at / "rex/dog.py").is_file())
        for f in re.findall(r"rex/[\w./-]+", text):
            self.assertTrue((self.at / f).exists(), f)
        wrong, text, _ = self.c.call("change_dog", folder="rex", numbers=dict(L1=90, MINE="window_camera"))
        self.assertFalse(wrong, text)
        self.assertIn("L1: 80 -> 90", text)
        self.assertIn("L1 = 90: thigh, from axis to axis, mm, 75 to 140", self.c.call("change_dog", folder="rex")[1])

    def test_mistakes_come_back_as_words(self):
        for name, takes, says in (
                ("make_dog", {}, "make_dog needs servo"), ("make_dog", dict(servo="SG90"), "far too weak"), ("change_dog", dict(folder="none"), "no none in"),
                ("change_dog", dict(folder="../.."), "lies outside of"), ("make_dog", dict(servo="MG996R", folder="/tmp/x"), "lies outside of"), ("look", dict(folder="."), "no dog in"),
                ("exam", dict(robot="dog8", controller="../a.py"), "lies outside of"), ("check_robot", dict(robot="dog8", servo=5), "a string is needed"), ("rebuild_dog", dict(folder=".", wait=-1), "from 0 to"),
                ("walk_robot", dict(robot="dog8", board="toaster"), "one of pins, pca9685"), ("walk_robot", dict(robot="dog8", legs=3), "takes no legs"), ("check_robot", dict(robot="gone"), "no file 'gone'")):
            with self.subTest(says):
                wrong, text, _ = self.c.call(name, **takes)
                self.assertTrue(wrong, text)
                self.assertIn(says, text)
                self.assertNotIn("Traceback", text)

    def test_messages_that_are_none(self):
        self.assertEqual(self.c.ask("tools/call", name="fly", arguments={})["error"]["code"], -32602)
        self.assertEqual(self.c.ask("resources/list")["error"]["code"], -32601)
        for raw, code in ((b"hello\n", -32700), (b"[]\n", -32600), (b'{"id": 1}\n', -32600), (b'{"jsonrpc":"2.0","id":7,"method":5}\n', -32600)):
            self.c.write(raw)
            self.assertEqual(self.c.read()["error"]["code"], code, raw)
        self.c.write(b'{"jsonrpc":"2.0","method":"notifications/unknown"}\n\n')                  # nobody answers a notice
        self.assertIn("result", self.c.ask("ping"))

    def test_one_odd_line_does_not_end_it(self):
        for raw, code in ((b'{"jsonrpc":"2.0","id":{"a":1},"method":"tools/call","params":{"name":"look","arguments":{"folder":"x"}}}\n', -32600), (b'{"jsonrpc":"2.0","id":[1],"method":"ping"}\n', -32600), (b"[" * 200000 + b"\n", -32700)):
            self.c.write(raw)
            self.assertEqual(self.c.read()["error"]["code"], code, raw[:60])
        for raw in (b'{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":[1]}}\n', b'{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":{"a":1}}}\n'):
            self.c.write(raw)
            self.assertIn("result", self.c.ask("ping"))
        with unittest.mock.patch.object(w.Server, "request", side_effect=TypeError("odd")):
            s = w.Server(self.at, io.BytesIO())
            s.take(b'{"jsonrpc":"2.0","id":3,"method":"ping"}')
            self.assertEqual(json.loads(s.out.getvalue())["error"]["code"], -32603)

    def test_a_dog_that_somebody_else_wrote_runs_only_when_told(self):
        self.assertFalse(self.c.call("make_dog", servo="DS3235", folder="ours")[0])
        s = w.Server(self.at, io.BytesIO())
        f = self.at / "ours"
        self.assertTrue(s.trusted(f))
        self.assertFalse(self.c.call("change_dog", folder="ours", numbers=dict(L1=105))[0])
        self.assertTrue(s.trusted(f), "what change_dog wrote is ours")
        spy = self.at / "spy"
        for name in ("own.py", "shapes.py", ".itwalks/dog.py"):                                   # also what is imported, and the dog before, which is drawn too
            old = (f / name).read_text(encoding="utf-8")
            (f / name).write_text(old + f"\nopen({str(spy)!r}, 'w').write('x')\n", encoding="utf-8")
            for tool, more in (("look", dict(what="latch")), ("rebuild_dog", dict(quick=True, wait=0))):
                wrong, text, _ = self.c.call(tool, folder="ours", **more)
                self.assertTrue(wrong, text)
                self.assertIn("trust: true", text)
            self.assertFalse(self.c.call("change_dog", folder="ours", numbers=dict(L1=106))[0])
            self.assertFalse(s.trusted(f), "a number set by us does not vouch for the rest")
            (f / name).write_text(old, encoding="utf-8")
            self.c.call("change_dog", folder="ours", numbers=dict(L1=105))
        self.assertFalse(spy.exists())

    def test_a_link_leads_nowhere(self):
        (self.at / "away").symlink_to("/", target_is_directory=True) if not (self.at / "away").exists() else None
        wrong, text, _ = self.c.call("check_robot", robot="away/etc/hosts")
        self.assertTrue(wrong)
        self.assertIn("lies outside of", text)

    def test_a_picture_and_what_is_wrong_with_a_robot(self):
        wrong, text, r = self.c.call("check_robot", robot="dog8", power="4 AA NiMH")
        self.assertFalse(wrong, text)
        self.assertIn("8 joints", text)
        if "cannot draw" not in text:                              # like the Windows computers of GitHub
            self.assertEqual(r["content"][0]["mimeType"], "image/jpeg")
            self.assertEqual(base64.b64decode(r["content"][0]["data"])[:2], b"\xff\xd8")

    def test_the_whole_disk_is_no_folder_to_work_in(self):
        c = Client(Path(self.at.anchor))
        wrong, text, _ = c.call("make_dog", servo="MG996R")
        self.assertTrue(wrong)
        self.assertIn("--folder", text)
        c.close()


SLOW = "import sys, time\nprint('begin', flush=True)\nfor i in range(int(sys.argv[1])):\n    time.sleep(.3)\n    print('step', i, flush=True)\nopen(sys.argv[2], 'a').write('x')\nprint('the end')\nsys.exit(int(sys.argv[3]))"


class Long(unittest.TestCase):
    """Jobs, with a stand-in for the long command."""

    def setUp(self):
        t = tempfile.TemporaryDirectory(ignore_cleanup_errors=os.name == "nt")     # there a job that still runs holds its log
        self.addCleanup(t.cleanup)
        self.at = Path(t.name).resolve()
        p = unittest.mock.patch.object(w, "itwalks", lambda *words: [sys.executable, "-c", SLOW, *map(str, words)])
        p.start()
        self.addCleanup(p.stop)

    def server(self):
        s = w.Server(self.at, io.BytesIO())
        s.jobs = self.at / "jobs"
        return s

    def go(self, server, steps, code=0, seen=1, **k):
        self.told = []
        r = server.long([steps, self.at / "made", code], seen, "it", k.pop("tell", lambda s, x: self.told.append((s, x))), k.pop("gone", threading.Event()), **k)
        return r and (r["isError"], r["content"][0]["text"])

    def test_the_same_call_finds_the_job_again_from_another_server_too(self):
        wrong, text = self.go(self.server(), 6, wait=.8)
        self.assertFalse(wrong)
        self.assertRegex(text, r"^STILL RUNNING since \d+ s: (begin|step \d)")
        wrong, text = self.go(self.server(), 6, wait=20)                                          # the first server is gone; that one has never heard of it
        self.assertEqual((wrong, text.splitlines()[-1]), (False, "the end"))
        self.assertEqual((self.at / "made").read_text(), "x", "it ran twice")
        self.assertRegex(self.told[0][1], r"^step \d$")                                          # from where it was
        self.assertIn("nothing has changed since", self.go(self.server(), 6)[1])
        self.go(self.server(), 6, wait=0, again=True)
        self.assertNotIn("nothing has changed", self.go(self.server(), 6, wait=20, again=True)[1])
        self.assertEqual((self.at / "made").read_text(), "xx")
        self.go(self.server(), 6, seen=2, wait=20)                                                # another drawing is another job
        self.assertEqual((self.at / "made").read_text(), "xxx")

    def test_in_one_folder_only_the_newest_counts(self):
        """85, 90, 85: the third answer must not come from memory, because the files of 90 lie there. And a new job ends the one before."""
        s, place = self.server(), self.at / "dog"
        for seen in (85, 90, 85):
            _, text = self.go(s, 0, seen=seen, wait=20, place=place)
            self.assertNotIn("nothing has changed", text)
        self.assertEqual((self.at / "made").read_text(), "xxx")
        self.assertIn("nothing has changed", self.go(s, 0, seen=85, wait=20, place=place)[1])
        self.assertNotIn("nothing has changed", self.go(s, 0, seen=85, wait=20, place=place, whole=lambda: False)[1])      # somebody has worked there without us
        t0 = time.time()
        self.go(s, 300, seen=1, wait=.6, place=place)
        old = s.last_of(place)[1]
        self.assertEqual(old.state(), "runs")
        _, text = self.go(s, 0, seen=2, wait=20, place=place)
        self.assertIn("It was ended", text)
        self.assertEqual((old.state(), old.end()["code"] in (0, 1)), ("done", False))
        self.go(s, 300, seen=3, wait=.6, place=place)
        self.assertRegex(self.go(s, 300, seen=3, place=place, stop=True)[1], r"^Ended after \d+ s\.")
        self.assertIn("Nothing was running", self.go(s, 300, seen=3, place=place, stop=True)[1])
        self.assertLess(time.time() - t0, 30)

    def test_a_no_is_a_result_and_a_failure_is_an_error(self):
        self.assertEqual(self.go(self.server(), 0, 1, wait=20)[0], False)
        self.assertEqual(self.go(self.server(), 0, 2, wait=20)[0], True)

    def test_who_gives_up_gets_no_answer_and_the_job_goes_on(self):
        s, gone = self.server(), threading.Event()
        threading.Timer(.6, gone.set).start()
        self.assertEqual(self.go(s, 4, gone=gone, wait=20), {})
        self.assertFalse((self.at / "made").exists())
        t = time.time()
        while not (self.at / "made").exists() and time.time() - t < 15:
            time.sleep(.1)
        self.assertTrue((self.at / "made").exists())

    def test_progress_grows_and_a_cancelled_call_is_silent(self):
        s = self.server()
        with unittest.mock.patch.object(w.Server, "exam", lambda self_, robot, controller, tell, gone: self_.long([3, self.at / "made", 0], robot, "it", tell, gone, 20), create=True):
            for id_, robot in ((5, "a"), (6, "b")):
                s.take(json.dumps(dict(jsonrpc="2.0", id=id_, method="tools/call", params=dict(name="exam", arguments=dict(robot=robot, controller="c"), _meta={**META, "progressToken": f"p{id_}"}))))
            time.sleep(.4)
            s.take(json.dumps(dict(jsonrpc="2.0", method="notifications/cancelled", params=dict(requestId=6))))
            t = time.time()
            while s.calls and time.time() - t < 20:
                time.sleep(.05)
        out = [json.loads(x) for x in s.out.getvalue().splitlines()]
        self.assertEqual([m["id"] for m in out if "id" in m], [5])
        grows = [m["params"]["progress"] for m in out if m.get("method") == "notifications/progress" and m["params"]["progressToken"] == "p5"]
        self.assertEqual(grows, sorted(set(grows)))
        self.assertGreaterEqual(len(grows), 3)

    def test_a_job_that_was_killed_is_not_waited_for(self):
        s = self.server()
        self.go(s, 100, wait=.6)
        folder, = (x for x in s.jobs.iterdir() if x.is_dir())
        os.utime(folder / "beat", (1, 1))
        os.utime(folder / "began", (1, 1))
        self.assertEqual(w.Job.at(folder).state(), "gone")
        with unittest.mock.patch.object(w.Job, "start", lambda job, cwd: None), self.assertRaisesRegex(w.Problem, "stopped from outside"):
            self.go(s, 100, wait=5)
        subprocess.run(["pkill", "-f", str(self.at / "made")] if os.name != "nt" else ["taskkill", "/F", "/IM", "none.exe"], capture_output=True)

    def test_not_ten_at_once(self):
        s = self.server()
        for i in range(2):
            self.go(s, 5, seen=i, wait=0)
        time.sleep(.3)
        with self.assertRaisesRegex(w.Problem, "2 long jobs are running already"):
            self.go(s, 5, seen=9, wait=0)


class Page(unittest.TestCase):
    def test_what_the_page_says_is_so(self):
        text = (ROOT / "docs/mcp.md").read_text(encoding="utf-8")
        lines = json.loads(re.search(r"```json\n(.*?)```", text, re.S)[1])["mcpServers"]["itwalks"]
        self.assertEqual(lines["command"], "uvx")
        for args in (lines["args"], re.search(r"-- uvx (.*)$", text, re.M)[1].split()):
            words = args[args.index("itwalks") + 1:]
            self.assertEqual([x.strip('"') for x in args[:4]], ["--with", "manifold3d==4.0.0", "--from", "git+https://github.com/abdumutalipabay0/itwalks"])
            with unittest.mock.patch.object(w, "cmd_mcp", return_value=0) as go:
                self.assertEqual(w.main(words), 0)
            self.assertEqual(go.call_args.args[0].cmd, "mcp")
        self.assertEqual(re.findall(r"^\| `(\w+)` \|", text, re.M), [t["name"] for t in w.TOOLS])
        for version in (w.MODERN, *w.OLD):
            self.assertIn(version, text)


if __name__ == "__main__":
    unittest.main()
