import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from launch import launch, task_specs, producer_command, exclusive_launch

class LauncherTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root/'private').mkdir()
        self.brief = self.root/'brief.json'
        self.brief.write_text(Path(__file__).with_name('brief.example.json').read_text(encoding='utf-8'), encoding='utf-8')
        self.dest = self.root/'output'
        self.specs = task_specs(self.root, {'identities':{'producer':'A','reviewer':'B'}}, 'python.exe')
        self.events = []
    def tearDown(self):
        self.temp.cleanup()
    def scheduler(self, script, data):
        action = 'start' if 'Start-ScheduledTask' in script else 'stop' if 'Stop-ScheduledTask' in script else 'verify'
        self.events.append((action, data.get('name')))
    def runner(self, args):
        self.events.append(('controller', args))
        return SimpleNamespace(returncode=0)
    def run_job(self, message='-go', scheduler=None, runner=None):
        return launch(self.root,self.specs,self.brief,self.dest,message,60,scheduler=scheduler or self.scheduler,runner=runner or self.runner)
    def test_no_go(self):
        for text in ('GO yok', '"-go"', 'BAŞLA'):
            with self.assertRaises(RuntimeError): self.run_job(text)
        self.assertEqual(self.events,[])
    def test_existing_destination(self):
        self.dest.mkdir()
        with self.assertRaises(RuntimeError): self.run_job()
        self.assertEqual(self.events,[])
    def test_order_and_single_go(self):
        self.assertEqual(self.run_job(),0)
        self.assertEqual([x[0] for x in self.events],['verify','start','start','controller','stop','stop'])
        self.assertIn('--message=-go',self.events[3][1])
        self.assertNotEqual(self.events[1][1],self.events[2][1])
    def test_second_start_fails(self):
        def fail(script,data):
            if 'Start-ScheduledTask' in script and data['name'].endswith('reviewer'): raise RuntimeError('blocked')
            self.scheduler(script,data)
        with self.assertRaises(RuntimeError): self.run_job(scheduler=fail)
        self.assertEqual([x[0] for x in self.events],['verify','start','stop'])
    def test_controller_failure_propagated(self):
        self.assertEqual(self.run_job(runner=lambda _:SimpleNamespace(returncode=1)),1)
        self.assertEqual([x[0] for x in self.events],['verify','start','start','stop','stop'])
    def test_parallel_launch_blocked(self):
        with exclusive_launch(self.root):
            with self.assertRaises(OSError): self.run_job()
        self.assertEqual(self.events,[])
    def test_native_cli_presets(self):
        for engine in ('codex','claude','antigravity','kimi'):
            args = producer_command(engine,'agent.exe')
            self.assertEqual(args[0], 'agent.exe')
            self.assertFalse(any('danger' in a or 'yolo' in a for a in args))
        self.assertEqual(producer_command('codex','node.exe','cli.js')[:2],['node.exe','cli.js'])

if __name__=='__main__': unittest.main()
