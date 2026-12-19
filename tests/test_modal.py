"""Offline tests for the Modal integration (no network, no Modal token, no spend).

Run:  python -m unittest tests.test_modal -v      (from the repo root)
"""
import contextlib
import copy
import datetime as dt
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "modal_app"))
import modal_job as mj  # noqa: E402

POLICY = mj.load_policy()
NOW = dt.datetime(2026, 12, 15, 12, 0, tzinfo=dt.timezone.utc)


def spec(kind="probe", **kw):
    return dict(kind=kind, **kw)


def evidence(now=NOW, **over):
    ev = {"provider": "modal", "noExtraCharge": True, "overageDisabled": True, "userApproved": True,
          "evidence": "kullanici onayi", "verifiedAt": now.isoformat(),
          "validUntil": (now + dt.timedelta(days=31)).isoformat()}
    ev.update(over)
    return ev


def fresh(attested=True):
    d = mj.new_ledger()
    if attested:
        d["cost_evidence"] = evidence()
    return d


class PolicyTests(unittest.TestCase):
    def test_verified_rates_and_caps(self):
        r = POLICY["rates"]
        self.assertEqual(r["t4_per_s"], 0.00015)
        self.assertEqual(POLICY["monthly_credit_usd"], 30.0)
        self.assertLess(POLICY["monthly_soft_cap_usd"], POLICY["monthly_credit_usd"])
        self.assertEqual(POLICY["gpu_concurrency_limit"], 1)
        self.assertGreaterEqual(r["uncertain_multiplier"], 1.0)

    def test_every_job_fits_per_job_cap(self):
        for kind, k in POLICY["kinds"].items():
            if k["implemented"]:
                est = mj.estimate(k["resource"], k["max_seconds"], POLICY)
                self.assertLessEqual(est, POLICY["per_job_cap_usd"], kind)

    def test_function_timeouts_bound_every_kind(self):
        for kind, k in POLICY["kinds"].items():
            self.assertLessEqual(k["max_seconds"], POLICY["resources"][k["resource"]]["function_timeout_s"], kind)


class CostEvidenceTests(unittest.TestCase):
    def test_task_paid_grant_keeps_all_budget_caps(self):
        spec_value = spec("ffmpeg", args=["-i","a.mp4","out/a.mp4"])
        entry = mj.reserve(fresh(attested=False), spec_value, POLICY, NOW, task_paid=True)
        self.assertGreater(entry["reserved_usd"], 0)
        import copy
        policy = copy.deepcopy(POLICY)
        policy["per_job_cap_usd"] = 0
        with self.assertRaises(mj.GuardError):
            mj.reserve(fresh(attested=False), spec_value, policy, NOW, task_paid=True)
        ledger = fresh(attested=False)
        ledger["killswitch"] = True
        with self.assertRaises(mj.GuardError):
            mj.reserve(ledger, spec_value, POLICY, NOW, task_paid=True)

    PROD = dict(kind="ffmpeg", args=["-i", "in/a.mp4", "out/a.mp4"])

    def test_production_job_refused_without_evidence(self):
        with self.assertRaises(mj.GuardError) as c:
            mj.reserve(fresh(attested=False), dict(self.PROD), POLICY, NOW)
        self.assertIn("attest-cost", str(c.exception))

    def test_diagnostics_run_without_evidence(self):
        for k in ("probe", "gpu_probe"):
            mj.reserve(fresh(attested=False), spec(k), POLICY, NOW)

    def test_valid_evidence_allows_production(self):
        mj.reserve(fresh(), dict(self.PROD), POLICY, NOW)

    def test_expired_or_forged_evidence_refused(self):
        later = NOW + dt.timedelta(days=32)
        with self.assertRaises(mj.GuardError):
            mj.reserve(fresh(), dict(self.PROD), POLICY, later)
        bad = [dict(noExtraCharge=False), dict(overageDisabled=False), dict(userApproved=False),
               dict(evidence="  "), dict(provider="gemini-api"),
               dict(validUntil=(NOW + dt.timedelta(days=90)).isoformat()), dict(verifiedAt="bozuk")]
        for over in bad:
            d = fresh(attested=False)
            d["cost_evidence"] = evidence(**over)
            with self.assertRaises(mj.GuardError, msg=over):
                mj.reserve(d, dict(self.PROD), POLICY, NOW)

    def test_agents_cannot_attest(self):
        ctx = {"ledger": lambda: None}
        with self.assertRaises(mj.GuardError) as c:
            mj.cmd_attest_cost(None, ctx, tty=False)
        self.assertIn("TTY", str(c.exception))

    def test_attest_requires_typed_confirmation_and_records(self):
        with tempfile.TemporaryDirectory() as t:
            led = mj.FileLedger(Path(t) / "l.json")
            ctx = {"ledger": lambda: led}
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertFalse(mj.cmd_attest_cost(None, ctx, tty=True, ask=lambda _: "evet")["recorded"])
                self.assertFalse((Path(t) / "l.json").exists())
                self.assertTrue(mj.cmd_attest_cost(None, ctx, tty=True, ask=lambda _: "ONAYLA")["recorded"])
            self.assertTrue(mj.evidence_valid(led.load(None), dt.datetime.now(dt.timezone.utc)))


class RoutingTests(unittest.TestCase):
    def test_kind_decides_resource(self):
        self.assertEqual(mj.route(spec("ffmpeg"), POLICY)["resource"], "cpu")
        self.assertEqual(mj.route(spec("gpu_probe"), POLICY)["resource"], "gpu_t4")

    def test_caller_cannot_upgrade_to_gpu(self):
        with self.assertRaises(mj.GuardError):
            mj.route(spec("probe", resource="gpu_t4"), POLICY)

    def test_unknown_and_unimplemented_refused(self):
        for k in ("nope", "blender_cycles", "whisper_large"):
            with self.assertRaises(mj.GuardError):
                mj.route(spec(k), POLICY)

    def test_max_seconds_is_clipped_never_raised(self):
        self.assertEqual(mj.route(spec("probe", max_seconds=99999), POLICY)["max_seconds"], 60)
        self.assertEqual(mj.route(spec("probe", max_seconds=10), POLICY)["max_seconds"], 10)
        for bad in (0, -5, True, "9"):
            with self.assertRaises(mj.GuardError):
                mj.route(spec("probe", max_seconds=bad), POLICY)

    def test_gpu_probe_worst_case_value(self):
        rate = (2 * 0.0000131 + 8 * 0.00000222) * 3.0 + 0.00015
        self.assertAlmostEqual(mj.per_second_rate("gpu_t4", POLICY), rate, places=9)
        self.assertAlmostEqual(mj.estimate("gpu_t4", 60, POLICY), (60 + 45) * rate * 1.5, places=5)
        self.assertLess(mj.estimate("gpu_t4", 60, POLICY), 0.05)


class LedgerGuardTests(unittest.TestCase):
    def test_reserve_records_full_reservation(self):
        d = fresh()
        e = mj.reserve(d, spec("probe"), POLICY, NOW)
        d["entries"][e["job_id"]] = e
        self.assertEqual(mj.month_spent(d, NOW), e["reserved_usd"])

    def test_monthly_soft_cap_blocks(self):
        d = fresh()
        d["entries"]["x"] = dict(job_id="x", kind="probe", resource="cpu", max_seconds=60, state="done",
                                 reserved_usd=24.99, actual_usd=24.99, month="2026-12",
                                 created_at=0, expires_at=0)
        with self.assertRaises(mj.GuardError) as c:
            mj.reserve(d, spec("ffmpeg", args=["-i", "a.mp4", "out/a.mp4"]), POLICY, NOW)
        self.assertIn("Aylik", str(c.exception))

    def test_per_job_cap_blocks(self):
        p = copy.deepcopy(POLICY)
        p["per_job_cap_usd"] = 0.001
        with self.assertRaises(mj.GuardError):
            mj.reserve(fresh(), spec("gpu_probe"), p, NOW)

    def test_only_one_gpu_at_a_time(self):
        d = fresh()
        e = mj.reserve(d, spec("gpu_probe"), POLICY, NOW)
        d["entries"][e["job_id"]] = e
        with self.assertRaises(mj.GuardError):
            mj.reserve(d, spec("gpu_probe"), POLICY, NOW)
        # a CPU job is unaffected
        mj.reserve(d, spec("probe"), POLICY, NOW)

    def test_killswitch_blocks_everything_until_resume(self):
        d = fresh()
        d["killswitch"] = True
        with self.assertRaises(mj.GuardError):
            mj.reserve(d, spec("probe"), POLICY, NOW)
        d["killswitch"] = False
        mj.reserve(d, spec("probe"), POLICY, NOW)

    def test_unsettled_and_expired_count_full_reservation(self):
        d = fresh()
        e = mj.reserve(d, spec("probe"), POLICY, NOW)
        d["entries"][e["job_id"]] = e
        for state in ("reserved", "running", "expired", "killed"):
            e["state"] = state
            self.assertEqual(mj.entry_cost(e), e["reserved_usd"], state)

    def test_settle_ok_is_capped_by_reservation(self):
        d = fresh()
        e = mj.reserve(d, spec("gpu_probe", max_seconds=10), POLICY, NOW)
        mj.settle(e, {"status": "ok", "elapsed_s": 5}, POLICY)
        self.assertEqual(e["state"], "done")
        self.assertLess(e["actual_usd"], e["reserved_usd"])
        mj.settle(e, {"status": "error", "elapsed_s": 10 ** 6}, POLICY)
        self.assertEqual(e["state"], "failed")
        self.assertEqual(e["actual_usd"], e["reserved_usd"])

    def test_garbage_result_never_lowers_cost(self):
        d = fresh()
        e = mj.reserve(d, spec("probe"), POLICY, NOW)
        mj.settle(e, None, POLICY)
        self.assertEqual(e["state"], "expired")
        self.assertEqual(mj.entry_cost(e), e["reserved_usd"])

    def test_previous_month_not_counted_and_pruned(self):
        d = fresh()
        d["entries"]["old"] = dict(job_id="old", kind="probe", resource="cpu", max_seconds=1, state="done",
                                   reserved_usd=20.0, actual_usd=20.0, month="2026-11", created_at=0, expires_at=0)
        self.assertEqual(mj.month_spent(d, NOW), 0.0)
        d["entries"]["ancient"] = dict(d["entries"]["old"], month="2026-01")
        mj.prune(d, NOW)
        self.assertIn("old", d["entries"])
        self.assertNotIn("ancient", d["entries"])

    def test_expired_gpu_reservation_frees_the_slot_but_keeps_cost(self):
        d = fresh()
        e = mj.reserve(d, spec("gpu_probe"), POLICY, NOW)
        d["entries"][e["job_id"]] = e
        later = NOW + dt.timedelta(seconds=e["expires_at"] - NOW.timestamp() + 1)
        self.assertEqual(mj.active_gpu(d, later), [])
        self.assertEqual(mj.month_spent(d, later), e["reserved_usd"])


class LedgerPersistenceTests(unittest.TestCase):
    def test_roundtrip_and_version_conflict(self):
        with tempfile.TemporaryDirectory() as t:
            led = mj.FileLedger(Path(t) / "l.json")
            box = {}

            def add(data, now):
                e = mj.reserve(data, spec("probe"), POLICY, now)
                data["entries"][e["job_id"]] = e
                box["id"] = e["job_id"]
            mj.mutate(led, add, now=NOW)
            self.assertEqual(led.load(NOW)["version"], 1)
            self.assertIn(box["id"], led.load(NOW)["entries"])
            with self.assertRaises(mj.GuardError):
                led.save(led.load(NOW), 0)  # stale writer is rejected

    def test_refused_job_does_not_write_ledger(self):
        with tempfile.TemporaryDirectory() as t:
            led = mj.FileLedger(Path(t) / "l.json")
            with self.assertRaises(mj.GuardError):
                mj.mutate(led, lambda d, n: mj.reserve(d, spec("nope"), POLICY, n), now=NOW)
            self.assertFalse((Path(t) / "l.json").exists())


class ValidationTests(unittest.TestCase):
    def test_drive_paths(self):
        ok = spec("ffmpeg", args=["-i", "in/a.mp4", "out/a.mp4"],
                  drive={"pull": [{"from": "Projects/P/in", "to": "in"}], "push": [{"from": "out", "to": "Projects/P/exports"}]})
        mj.validate_spec(ok, POLICY)
        bad_remote = ["../x", "/abs", "Other/x", "Projects/../x", "Projects//x", "C:/x", "Projects\\x", "~/x", ""]
        for r in bad_remote:
            s = spec("ffmpeg", args=["-i", "in/a", "out/a"], drive={"pull": [{"from": r, "to": "in"}]})
            with self.assertRaises(mj.GuardError, msg=r):
                mj.validate_spec(s, POLICY)
        with self.assertRaises(mj.GuardError):
            mj.validate_spec(spec("probe", drive={"delete": []}), POLICY)

    def test_ffmpeg_args_cannot_read_urls_or_absolute_paths(self):
        for bad in ("http://x/y.mp4", "concat:a|b", "file:/etc/passwd", "/etc/passwd", "../a.mp4", "pipe:0"):
            with self.assertRaises(mj.GuardError, msg=bad):
                mj.validate_spec(spec("ffmpeg", args=["-i", bad, "out/a.mp4"]), POLICY)

    def test_script_path_must_be_relative(self):
        mj.validate_spec(spec("script_cpu", args=["tools/x.py"]), POLICY)
        with self.assertRaises(mj.GuardError):
            mj.validate_spec(spec("script_cpu", args=["../x.py"]), POLICY)
        with self.assertRaises(mj.GuardError):
            mj.validate_spec(spec("script_cpu"), POLICY)


class CloudHelpersTests(unittest.TestCase):
    def setUp(self):
        try:
            import genstudio_cloud as g
        except ImportError:
            self.skipTest("modal SDK kurulu degil (pip install modal)")
        self.g = g

    def test_rclone_is_copy_only(self):
        for direction in ("pull", "push"):
            cmd = self.g.rclone_cmd(direction, "Projects/P/x", "out")
            self.assertEqual(cmd[:2], ["rclone", "copy"])
            self.assertFalse({"sync", "move", "delete", "purge", "bisync"} & set(cmd))
        self.assertEqual(self.g.rclone_cmd("pull", "Projects/P/x", "in")[2:4], ["gdrive:Projects/P/x", "in"])
        self.assertEqual(self.g.rclone_cmd("push", "Projects/P/x", "out")[2:4], ["out", "gdrive:Projects/P/x"])

    def test_cloud_side_validation_matches_controller(self):
        for bad in ("../x", "/abs", "Other/x", "Projects/../x"):
            with self.assertRaises(ValueError, msg=bad):
                self.g.rclone_cmd("pull", bad, "in")
        with self.assertRaises(ValueError):
            self.g.rclone_cmd("push", "Projects/P", "../out")

    def test_run_job_probe_in_temp_dir(self):
        with tempfile.TemporaryDirectory() as w, tempfile.TemporaryDirectory() as c:
            res = self.g.run_job({"job_id": "t1", "kind": "script_cpu", "max_seconds": 20,
                                  "args": ["hello.py", "a"]}, work_root=w, code_root=c)
            self.assertEqual(res["status"], "error")  # script missing -> clear error, nothing runs
            self.assertIn("script yok", res["error"])
            (Path(c) / "hello.py").write_text("import sys,pathlib\npathlib.Path('out').mkdir(exist_ok=True)\n"
                                              "pathlib.Path('out/r.txt').write_text('x'+sys.argv[1])\nprint('hi')\n")
            res = self.g.run_job({"job_id": "t2", "kind": "script_cpu", "max_seconds": 20,
                                  "args": ["hello.py", "a"]}, work_root=w, code_root=c)
            self.assertEqual(res["status"], "ok", res)
            self.assertIn("hi", res["stdout_tail"])
            self.assertEqual(res["outputs"][0]["bytes"], 2)
            self.assertTrue((Path(w) / "t2" / "result.json").exists())

    def test_run_job_timeout_is_enforced(self):
        with tempfile.TemporaryDirectory() as w, tempfile.TemporaryDirectory() as c:
            (Path(c) / "slow.py").write_text("import time\ntime.sleep(30)\n")
            res = self.g.run_job({"job_id": "t3", "kind": "script_cpu", "max_seconds": 3,
                                  "args": ["slow.py"]}, work_root=w, code_root=c)
            self.assertEqual(res["status"], "timeout")
            self.assertLess(res["elapsed_s"], 8)


class EmitAndCliTests(unittest.TestCase):
    def test_normal_mode_prints_json_to_stdout(self):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            mj.emit({"ok": True, "n": 1}, mcp=False)
        self.assertEqual(json.loads(buf.getvalue()), {"ok": True, "n": 1})

    def test_mcp_mode_uses_error_channel_with_marker(self):
        with self.assertRaises(SystemExit) as c:
            mj.emit({"ok": True, "n": 1}, mcp=True)
        msg = str(c.exception.code)
        self.assertTrue(msg.startswith("GS-RESULT "))
        self.assertEqual(json.loads(msg[len("GS-RESULT "):]), {"ok": True, "n": 1})

    def test_plan_cli_has_no_side_effects(self):
        with tempfile.TemporaryDirectory() as t:
            sp = Path(t) / "s.json"
            sp.write_text(json.dumps(spec("gpu_probe")))
            led = Path(t) / "l.json"
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                rc = mj.main(["--ledger-file", str(led), "plan", str(sp)])
            out = json.loads(buf.getvalue())
            self.assertEqual(rc, 0)
            self.assertEqual(out["route"]["resource"], "gpu_t4")
            self.assertFalse(led.exists())

    def test_refusal_exit_code_and_message(self):
        with tempfile.TemporaryDirectory() as t:
            sp = Path(t) / "s.json"
            sp.write_text(json.dumps(spec("probe", resource="gpu_t4")))
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                rc = mj.main(["plan", str(sp)])
            self.assertEqual(rc, 2)
            self.assertFalse(json.loads(buf.getvalue())["ok"])

    def test_budget_cli_with_local_ledger(self):
        with tempfile.TemporaryDirectory() as t:
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                mj.main(["--ledger-file", str(Path(t) / "l.json"), "budget"])
            out = json.loads(buf.getvalue())
            self.assertEqual(out["spent_or_reserved_usd"], 0.0)
            self.assertEqual(out["soft_cap_usd"], 25.0)

    def test_mcp_snippet_is_self_contained_and_compiles(self):
        code = mj.build_snippet(["budget"])
        compile(code, "<snippet>", "exec")
        self.assertIn("mcp=True", code)

    def test_mcp_loader_is_short_and_compiles(self):
        code = mj.build_loader(["budget"])
        compile(code, "<loader>", "exec")
        self.assertLess(len(code), 700)
        self.assertIn("_boot/", code)


class GatewayTests(unittest.TestCase):
    def test_build_req_whitelist(self):
        self.assertEqual(mj.build_req("budget"), {"cmd": "budget"})
        self.assertEqual(mj.build_req("status", "j1"), {"cmd": "status", "job_id": "j1"})
        for bad in ("resume", "attest-cost", "deploy", "sync-code"):
            with self.assertRaises(mj.GuardError):
                mj.build_req(bad)
        with self.assertRaises(mj.GuardError):
            mj.build_req("submit")

    def test_build_req_spec_is_embedded(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "s.json"
            f.write_text(json.dumps(spec("probe")), encoding="utf-8")
            self.assertEqual(mj.build_req("submit", str(f))["spec"]["kind"], "probe")

    def test_remote_snippet_compiles_and_is_short(self):
        code = mj.build_remote_snippet("budget")
        compile(code, "<remote>", "exec")
        self.assertLess(len(code), 400)
        self.assertIn("GS-RESULT", code)

    def test_server_dispatch_refuses_user_only_commands_and_runs_budget(self):
        try:
            import genstudio_cloud as g
        except ImportError:
            self.skipTest("modal SDK kurulu degil (pip install modal)")
        for bad in ("resume", "attest-cost", "deploy"):
            self.assertFalse(g.api_dispatch({"cmd": bad}, mj)["ok"])
        self.assertFalse(g.api_dispatch({"cmd": "submit"}, mj)["ok"])
        self.assertFalse(g.api_dispatch({"cmd": "status"}, mj)["ok"])
        with tempfile.TemporaryDirectory() as d:
            fake = type("M", (), {})()
            fake.load_policy = mj.load_policy
            fake.VolumeLedger = lambda: mj.FileLedger(str(Path(d) / "l.json"))
            fake.GuardError = mj.GuardError
            fake.COMMANDS = mj.COMMANDS
            r = g.api_dispatch({"cmd": "budget"}, fake, tmpdir=d)
            self.assertTrue(r["ok"])
            self.assertEqual(r["spent_or_reserved_usd"], 0)
            r = g.api_dispatch({"cmd": "plan", "spec": spec("probe")}, fake, tmpdir=d)
            self.assertTrue(r["ok"])
            r = g.api_dispatch({"cmd": "plan", "spec": spec("probe", resource="gpu_t4")}, fake, tmpdir=d)
            self.assertFalse(r["ok"])  # the caller cannot pick or upgrade the resource


if __name__ == "__main__":
    unittest.main(verbosity=2)
