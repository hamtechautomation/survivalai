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


class ChromeTests(unittest.TestCase):
    def test_header_library_link_is_relative(self):
        self.assertIn('href="index.html"', site.header_html('about.html'))
        self.assertIn('href="../index.html"', site.header_html('sections/medical.html'))
        self.assertNotIn('href="/index.html"', site.header_html('sections/medical.html'))

    def test_header_site_links_are_absolute(self):
        h = site.header_html('sections/medical.html')
        for url in ('https://bunkerbot.co.uk/#what', 'https://bunkerbot.co.uk/install.html',
                    'https://bunkerbot.co.uk/book.html'):
            self.assertIn('href="%s"' % url, h)
        self.assertIn('>Bunker Bot</a>', h)

    def test_header_keeps_app_buttons_on_app_pages_only(self):
        app = site.header_html('sections/medical.html')
        for needle in ('id="menu-toggle"', 'id="aria-toggle"', 'class="header-actions"', 'sos-btn'):
            self.assertIn(needle, app)
        plain = site.header_html('404.html')
        self.assertNotIn('id="menu-toggle"', plain)
        self.assertNotIn('id="aria-toggle"', plain)
        self.assertIn('sos-btn', plain)

    def test_emergency_link_opens_emergency_mode(self):
        self.assertIn('href="../index.html#sos"', site.header_html('sections/food.html'))
        self.assertIn('href="index.html#sos"', site.header_html('about.html'))

    def test_footer_links_and_facts(self):
        f = site.footer_html('sections/medical.html', {'version': '1.4', 'release_date': '2026-11-23'})
        for needle in ('href="../about.html"', 'href="../changelog.html"', 'github.com', 'TRADETRACKHQ',
                       'CC BY-SA', '<span data-fact="version">', '<span data-fact="release_date">'):
            self.assertIn(needle, f)
        page = '<!-- site:footer:start --><!-- site:footer:end -->'
        out = site.process_html(page, 'about.html', {'version': '1.4', 'release_date': '2026-11-23'})
        self.assertIn('v<span data-fact="version">1.4</span>', out)
        self.assertEqual(site.process_html(out, 'about.html', {'version': '1.4', 'release_date': '2026-11-23'}), out)

    def test_blocks_registered(self):
        self.assertIn('header', site.BLOCKS)
        self.assertIn('footer', site.BLOCKS)


if __name__ == '__main__':
    unittest.main()
