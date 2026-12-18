import importlib.util
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location('site_tool', os.path.join(ROOT, 'tools', 'site.py'))
site = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(site)

FACTS = {'sections': 59, 'books': 33}
SAMPLE_PAGE = ('<html><body><!-- site:header:start -->old<!-- site:header:end -->'
               '<p><span data-fact="sections">1</span> sections</p></body></html>')


class BlockTests(unittest.TestCase):
    def test_replace_block_swaps_body_keeps_markers(self):
        h = 'a<!-- site:header:start -->old<!-- site:header:end -->b'
        self.assertEqual(site.replace_block(h, 'header', 'new'),
                         'a<!-- site:header:start -->new<!-- site:header:end -->b')

    def test_replace_block_missing_markers_raises(self):
        with self.assertRaises(ValueError):
            site.replace_block('no markers', 'header', 'x')

    def test_replace_block_duplicate_markers_raises(self):
        h = '<!-- site:header:start --><!-- site:header:end -->' * 2
        with self.assertRaises(ValueError):
            site.replace_block(h, 'header', 'x')

    def test_fill_facts(self):
        self.assertEqual(site.fill_facts('<span data-fact="sections">29</span>', {'sections': 59}),
                         '<span data-fact="sections">59</span>')

    def test_fill_facts_unknown_key(self):
        with self.assertRaises(KeyError):
            site.fill_facts('<span data-fact="nope">1</span>', {})

    def test_idempotent_second_run_no_change(self):
        once = site.process_html(SAMPLE_PAGE, 'about.html', FACTS)
        self.assertEqual(site.process_html(once, 'about.html', FACTS), once)

    def test_page_without_markers_left_alone(self):
        self.assertEqual(site.process_html('<p>hi</p>', 'about.html', FACTS), '<p>hi</p>')

    def test_facts_file_matches_repo(self):
        f = site.load_facts(ROOT)
        self.assertEqual(f['sections'], len([p for p in os.listdir(os.path.join(ROOT, 'sections')) if p.endswith('.html')]))
        self.assertEqual(f['plates'], 174)


if __name__ == '__main__':
    unittest.main()
