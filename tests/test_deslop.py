import importlib.util
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location('deslop_tool', os.path.join(ROOT, 'tools', 'deslop.py'))
deslop = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(deslop)

SAMPLE = ('<h2>🔥 Fire</h2><div class="reveal card"><span class="callout-icon">⚠️</span> Careful</div>'
          '<p>🦙 Ollama ✓ ok</p><script>const a="⚠️";</script>'
          '<!-- site:header:start -->🤖 keep<!-- site:header:end -->')


class DeslopTests(unittest.TestCase):
    def test_callout_emoji_becomes_svg(self):
        out = deslop.clean('<span class="callout-icon">⚠️</span>', 'x.html')
        self.assertIn('<svg class="bb-ico"', out)
        self.assertNotIn('⚠', out)

    def test_unknown_emoji_removed(self):
        self.assertEqual(deslop.clean('<p>🦙 Ollama</p>', 'x.html'), '<p>Ollama</p>')

    def test_reveal_class_removed(self):
        self.assertEqual(deslop.clean('<section class="reveal card">', 'x.html'), '<section class="card">')

    def test_allowed_marks_kept(self):
        self.assertEqual(deslop.clean('<p>✓ done → next</p>', 'x.html'), '<p>✓ done → next</p>')

    def test_scripts_untouched(self):
        s = '<script>const a="⚠️";</script>'
        self.assertEqual(deslop.clean(s, 'x.html'), s)

    def test_site_blocks_untouched(self):
        s = '<!-- site:header:start -->🤖 x<!-- site:header:end -->'
        self.assertEqual(deslop.clean(s, 'x.html'), s)

    def test_check_and_cross_get_hidden_yes_no(self):
        out = deslop.clean('<td>\u2705</td><td>\u274c</td><td><span class="callout-icon">\u2705</span></td>', 'x.html')
        self.assertEqual(out.count('<span class="sr-only">Yes</span>'), 1)
        self.assertEqual(out.count('<span class="sr-only">No</span>'), 1)
        self.assertEqual(deslop.clean(out, 'x.html'), out)

    def test_idempotent(self):
        once = deslop.clean(SAMPLE, 'x.html')
        self.assertEqual(deslop.clean(once, 'x.html'), once)


if __name__ == '__main__':
    unittest.main()
