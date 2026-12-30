import importlib.util
import json
import os
import re
import shutil
import subprocess
import tempfile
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

    def test_release_date_shows_as_day_month_year(self):
        # facts.json keeps the ISO date; pages show it the UK way.
        self.assertEqual(site.fill_facts('<span data-fact="release_date">2026-11-23</span>', {'release_date': '2026-11-23'}),
                         '<span data-fact="release_date">23 November 2026</span>')
        self.assertEqual(site.fill_facts('<span data-fact="release_date"></span>', {'release_date': '2027-01-05'}),
                         '<span data-fact="release_date">5 January 2027</span>')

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
        self.assertEqual(f['plates'], 177)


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
        for needle in ('href="../about.html"', 'href="../changelog.html"', 'github.com', 'HAMTECHAUTOMATION',
                       'CC BY-SA', '<span data-fact="version">', '<span data-fact="release_date">'):
            self.assertIn(needle, f)
        page = '<!-- site:footer:start --><!-- site:footer:end -->'
        out = site.process_html(page, 'about.html', {'version': '1.4', 'release_date': '2026-11-23'})
        self.assertIn('v<span data-fact="version">1.4</span>', out)
        self.assertEqual(site.process_html(out, 'about.html', {'version': '1.4', 'release_date': '2026-11-23'}), out)

    def test_blocks_registered(self):
        self.assertIn('header', site.BLOCKS)
        self.assertIn('footer', site.BLOCKS)


def image_size(path):
    """(width, height) of an image, read with macOS sips."""
    out = subprocess.run(['sips', '-g', 'pixelWidth', '-g', 'pixelHeight', path],
                         capture_output=True, text=True, check=True).stdout
    return tuple(int(n) for n in re.findall(r'pixel(?:Width|Height): (\d+)', out))


class BookImageTests(unittest.TestCase):
    """Book art is made at deploy from the private kit, never committed (Review Focus 3)."""

    @classmethod
    def setUpClass(cls):
        cls.kit = tempfile.mkdtemp()
        out = os.path.join(cls.kit, 'plate', 'out')
        os.makedirs(out)
        icon = os.path.join(ROOT, 'assets', 'icons', 'apple-touch-icon.png')
        # A tall "plate", 1238 x 1650 like the kit's, and a wide "cover wrap", both made from a repo PNG.
        subprocess.run(['sips', '-z', '1650', '1238', icon, '--out', os.path.join(out, 'Plate11_Car_Power_Station.png')],
                       capture_output=True, check=True)
        subprocess.run(['sips', '-z', '1569', '2400', icon, '--out', os.path.join(out, 'Cover_full.png')],
                       capture_output=True, check=True)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.kit)

    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_book_images_skip_without_kit(self):
        self.assertEqual(site.make_book_images(self.tmp, '/nonexistent', FACTS), [])
        self.assertFalse(os.path.exists(os.path.join(self.tmp, 'book')))

    def test_book_images_from_kit(self):
        paths = site.make_book_images(self.tmp, self.kit, {'snapshot': ['Plate11_Car_Power_Station']})
        big, small = os.path.join(self.tmp, 'book', '11.jpg'), os.path.join(self.tmp, 'book', '11-sm.jpg')
        self.assertIn(big, paths)
        self.assertIn(small, paths)
        self.assertLessEqual(max(image_size(big)), 1000)
        self.assertLessEqual(max(image_size(small)), 480)

    def test_book_cover_is_front_panel_only(self):
        paths = site.make_book_images(self.tmp, self.kit, {'snapshot': []})
        cover = os.path.join(self.tmp, 'book', 'cover.jpg')
        self.assertIn(cover, paths)
        w, h = image_size(cover)
        self.assertLess(w, h)                       # portrait: one board, not the wide wrap
        self.assertLessEqual(max(w, h), 1000)

    def test_missing_plate_is_skipped_not_fatal(self):
        paths = site.make_book_images(self.tmp, self.kit, {'snapshot': ['Plate99_Not_Drawn_Yet']})
        self.assertFalse(any(p.endswith('99.jpg') for p in paths))

    def test_plates_dropped_from_the_snapshot_are_removed(self):
        os.makedirs(os.path.join(self.tmp, 'book'))
        stale = os.path.join(self.tmp, 'book', '7.jpg')
        open(stale, 'w').close()
        site.make_book_images(self.tmp, self.kit, {'snapshot': ['Plate11_Car_Power_Station']})
        self.assertFalse(os.path.exists(stale))

    def test_empty_plate_out_does_not_wipe_live_images(self):
        # plate/out exists but holds no plates (empty or half-built kit): the live images must survive, or
        # the deploy's sync --delete would take them off the site.
        kit = os.path.join(self.tmp, 'kit')
        os.makedirs(os.path.join(kit, 'plate', 'out'))
        os.makedirs(os.path.join(self.tmp, 'book'))
        live = os.path.join(self.tmp, 'book', '11.jpg')
        open(live, 'w').close()
        self.assertEqual(site.make_book_images(self.tmp, kit, {'snapshot': ['Plate11_Car_Power_Station']}), [])
        self.assertTrue(os.path.exists(live))

    def test_failed_plate_does_not_wipe_live_images(self):
        kit = os.path.join(self.tmp, 'kit')
        out = os.path.join(kit, 'plate', 'out')
        os.makedirs(out)
        with open(os.path.join(out, 'Plate11_Car_Power_Station.png'), 'w') as f:
            f.write('not a png: a plate still being drawn')
        os.makedirs(os.path.join(self.tmp, 'book'))
        live = os.path.join(self.tmp, 'book', '7.jpg')
        open(live, 'w').close()
        with self.assertRaises(subprocess.CalledProcessError):
            site.make_book_images(self.tmp, kit, {'snapshot': ['Plate11_Car_Power_Station']})
        self.assertTrue(os.path.exists(live))

    def test_book_folder_stays_out_of_git_and_packages(self):
        with open(os.path.join(ROOT, '.gitignore')) as f:
            self.assertIn('book/', f.read().split())
        with open(os.path.join(ROOT, 'build-packages.sh')) as f:
            self.assertIn("--exclude 'book'", f.read())


class BuyBlockTests(unittest.TestCase):
    def test_buy_block_registered(self):
        self.assertIn('buy', site.BLOCKS)

    def test_coming_soon_when_no_link(self):
        h = site.buy_html('book.html', {'book_url': ''})
        self.assertIn('Coming soon', h)
        self.assertIn('disabled', h)
        self.assertNotIn('href=', h)

    def test_buy_on_amazon_when_link_set(self):
        url = 'https://www.amazon.co.uk/dp/EXAMPLE'
        h = site.buy_html('book.html', {'book_url': url})
        self.assertIn('Buy on Amazon', h)
        self.assertIn('href="%s"' % url, h)
        self.assertNotIn('Coming soon', h)

    def test_snapshot_block_follows_facts(self):
        self.assertIn('snapshot', site.BLOCKS)
        h = site.snapshot_html('book.html', {'snapshot': ['Plate61_Rocket_Stove', 'Plate29_Water_In_The_House']})
        self.assertEqual(h.count('class="sheet plate'), 2)
        self.assertIn('src="book/61-sm.jpg"', h)
        self.assertIn('data-full="book/61.jpg"', h)
        self.assertIn('Plate 29 &middot; Water in the house', h)
        # The art contract: every image names a fallback to the plain placeholder and has alt text.
        self.assertEqual(h.count('onerror="this.closest(\'.sheet\').classList.add(\'sheet--empty\')"'), 2)
        self.assertIn('alt="Plate 61 from Bunker Bot&rsquo;s Logbook: rocket stove"', h)

    def test_header_marks_the_book_page(self):
        self.assertIn('book.html" aria-current="page">The book', site.header_html('book.html'))
        self.assertNotIn('aria-current', site.header_html('about.html'))

    def test_book_page_is_plain(self):
        self.assertIn('book.html', site.PLAIN)


ANSWERS = [
    {'q': 'How do I make water safe to drink?', 'answer': 'Boil it.\n\n- **Roll** it for 1 minute\n- Let it cool <then> drink',
     'cites': [{'book': 'Where There Is No Doctor', 'page': 12}], 'model': 'qwen3.8:27b', 'recorded': '2026-12-18'},
    {'q': 'What first?', 'answer': '1. Check on people\n2. Water',
     'cites': [{'book': 'UK Preparing for Emergencies', 'page': 3}, {'book': 'Book B', 'page': 9}],
     'model': 'qwen3.8:27b', 'recorded': '2026-12-18'},
]


class AnswersBlockTests(unittest.TestCase):
    """The home page's recorded answers, stamped from assets/home-answers.json so they also work from file://."""

    def test_answers_block_registered(self):
        self.assertIn('answers', site.BLOCKS)

    def test_one_chip_and_one_panel_per_answer(self):
        h = site.answers_html('home.html', {}, ANSWERS)
        self.assertEqual(h.count('class="ask-chip"'), 2)
        self.assertEqual(h.count('class="ask-answer"'), 2)
        self.assertIn('aria-pressed="true" aria-controls="ans-1">How do I make water safe to drink?</button>', h)
        self.assertIn('aria-pressed="false" aria-controls="ans-2">What first?</button>', h)
        self.assertIn('id="ans-2" hidden', h)          # only the first answer shows before a chip is tapped
        self.assertNotIn('id="ans-1" hidden', h)

    def test_hypothermia_answer_gets_a_999_line_outside_the_recording(self):
        a = [{'q': 'How do I treat hypothermia?', 'answer': 'Warm them slowly.', 'cites': [],
              'model': 'gemma4:12b', 'recorded': '2026-12-18'}]
        h = site.answers_html('home.html', {}, a)
        self.assertIn('<div class="ask-text"><p>Warm them slowly.</p></div>\n  <p class="ask-after">In an emergency call 999. If they are not breathing, start CPR.</p>', h)
        self.assertNotIn('999', site.answers_html('home.html', {}, ANSWERS))   # only under that answer

    def test_home_note_names_the_recording_model(self):
        # The demo answers came from a bigger model than the installers choose: home.html says so, by name.
        with open(os.path.join(ROOT, 'assets', 'home-answers.json'), encoding='utf-8') as f:
            models = {a['model'] for a in json.load(f)}
        with open(os.path.join(ROOT, 'home.html'), encoding='utf-8') as f:
            home = f.read()
        note = home[home.index('<!-- site:answers:end -->'):home.index('</section>', home.index('<!-- site:answers:end -->'))]
        for m in models:
            self.assertIn('recorded with %s' % m, note)
        self.assertIn('smaller model', note)

    def test_answer_text_is_rendered_not_edited(self):
        h = site.answers_html('home.html', {}, ANSWERS)
        self.assertIn('<p>Boil it.</p>', h)
        self.assertIn('<ul><li><strong>Roll</strong> it for 1 minute</li><li>Let it cool &lt;then&gt; drink</li></ul>', h)
        self.assertIn('<ol><li>Check on people</li><li>Water</li></ol>', h)

    def test_warning_emoji_shows_as_the_line_icon(self):
        # The answer text stays exactly as recorded; only the warning emoji is drawn with the site's icon.
        h = site.answer_markup('\u26a0\ufe0f **Warning:** do not drink it.')
        self.assertNotIn('\u26a0', h)
        self.assertIn('class="ui-icon"', h)
        self.assertIn('<strong>Warning:</strong> do not drink it.', h)

    def test_citations_and_recording_shown(self):
        h = site.answers_html('home.html', {}, ANSWERS)
        self.assertIn('Where There Is No Doctor &middot; p.12', h)
        self.assertIn('Book B &middot; p.9', h)
        self.assertIn('qwen3.8:27b', h)
        self.assertIn('18 December 2026', h)

    def test_indented_items_nest_inside_the_numbered_item_above(self):
        h = site.answer_markup('1.  **One**\n2.  **Two**:\n    *   a\n    *   b\n3.  **Three**')
        self.assertEqual(h, '<ol><li><strong>One</strong></li><li><strong>Two</strong>:<ul><li>a</li><li>b</li></ul></li>'
                            '<li><strong>Three</strong></li></ol>')

    def test_a_numbered_list_keeps_the_number_it_starts_at(self):
        self.assertEqual(site.answer_markup('Intro\n\n3. Third'), '<p>Intro</p><ol start="3"><li>Third</li></ol>')

    def test_a_citation_with_a_file_links_to_that_page_of_the_pdf(self):
        a = [{'q': 'Q?', 'answer': 'A.', 'model': 'gemma4:12b', 'recorded': '2026-12-20',
              'cites': [{'book': 'US Army Survival FM 3-05.70', 'page': 100, 'file': 'fm-3-05-70-survival.pdf'},
                        {'book': 'Book B', 'page': 9}]}]
        h = site.answers_html('home.html', {}, a)
        self.assertIn('<li><a href="pdfs/fm-3-05-70-survival.pdf#page=100">US Army Survival FM 3-05.70 &middot; p.100</a></li>', h)
        self.assertIn('<li>Book B &middot; p.9</li>', h)

    def test_recorded_citations_name_real_pdfs(self):
        with open(os.path.join(ROOT, 'assets', 'home-answers.json'), encoding='utf-8') as f:
            answers = json.load(f)
        with open(os.path.join(ROOT, 'search', 'pdf-chunks.json'), encoding='utf-8') as f:
            files = json.load(f)['sources']          # book title -> PDF file name, as the app links them
        for a in answers:
            for c in a['cites']:
                self.assertEqual(c.get('file'), files[c['book']], c)

    def test_reads_the_json_file_by_default(self):
        with open(os.path.join(ROOT, 'assets', 'home-answers.json')) as f:
            first = __import__('json').load(f)[0]['q']
        self.assertIn(first, site.answers_html('home.html', {}))


SHELVES = ['Water & food', 'First aid', 'Power & heat', 'Home & shelter', 'Comms & navigation',
           'Growing & animals', 'Disasters', 'Making & mending', 'British regions']


class ShelfTests(unittest.TestCase):
    """The Library's shelves and their counts come from one list: NAV_PAGES in assets/js/app.js."""

    def test_shelf_key(self):
        self.assertEqual(site.shelf_key('Water & food'), 'shelf_water_food')
        self.assertEqual(site.shelf_key('Comms & navigation'), 'shelf_comms_navigation')

    def test_nav_shelves_reads_app_js(self):
        shelves = site.nav_shelves()
        self.assertEqual([name for name, _ in shelves], SHELVES)
        hrefs = [h for _, items in shelves for h, _ in items]
        sections = sorted('sections/' + f for f in os.listdir(os.path.join(ROOT, 'sections')) if f.endswith('.html'))
        self.assertEqual(sorted(hrefs), sections)          # every guide on exactly one shelf, nothing else on a shelf

    def test_shelf_facts_count_each_shelf(self):
        f = site.shelf_facts()
        self.assertEqual(set(f), {site.shelf_key(n) for n in SHELVES})
        self.assertEqual(sum(f.values()), site.load_facts(ROOT)['sections'])

    def test_shelves_html_one_row_per_shelf(self):
        sample = [('Water & food', [('sections/field-water.html', 'Field Water'), ('sections/food.html', 'Food & Water')]),
                  ('First aid', [('sections/medical.html', 'Medical & First Aid')])]
        h = site.shelves_html('index.html', {}, sample)
        self.assertEqual(h.count('<section class="lib-shelf"'), 2)
        self.assertIn('<h2 id="shelf-water-food-h">Water &amp; food</h2>', h)
        self.assertIn('<span data-fact="shelf_water_food">2</span> guides', h)
        self.assertIn('<li><a href="sections/food.html">Food &amp; Water</a></li>', h)
        self.assertLess(h.index('field-water'), h.index('sections/food.html'))   # NAV_PAGES order kept

    def test_shelves_and_counts_on_pages_are_current(self):
        facts = dict(site.load_facts(ROOT), **site.shelf_facts())
        for page in ('index.html', 'home.html'):
            with open(os.path.join(ROOT, page), encoding='utf-8') as fh:
                src = fh.read()
            self.assertEqual(site.process_html(src, page, facts), src, '%s is stale: run python3 tools/site.py' % page)



class RootPageTests(unittest.TestCase):
    """home.html is served at / (CloudFront default root object); index.html stays the reading app at /index.html."""

    def test_seo_root_page_matches_cloudfront(self):
        spec = importlib.util.spec_from_file_location('seo_tool', os.path.join(ROOT, 'tools', 'seo.py'))
        seo = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(seo)
        self.assertEqual(seo.ROOT_PAGE, 'home.html')
        with open(os.path.join(ROOT, 'infra', 'cloudformation.yaml')) as f:
            self.assertRegex(f.read(), r'DefaultRootObject:\s*home\.html')

    def test_canonicals_sitemap_and_llms_follow(self):
        def read(p):
            with open(os.path.join(ROOT, p), encoding='utf-8') as f:
                return f.read()
        self.assertIn('<link rel="canonical" href="https://bunkerbot.co.uk/">', read('home.html'))
        self.assertIn('<link rel="canonical" href="https://bunkerbot.co.uk/index.html">', read('index.html'))
        sitemap = read('sitemap.xml')
        self.assertIn('<loc>https://bunkerbot.co.uk/index.html</loc>', sitemap)
        self.assertNotIn('<loc>https://bunkerbot.co.uk/home.html</loc>', sitemap)
        self.assertNotIn('https://bunkerbot.co.uk/home.html', read('llms.txt'))


# Download sizes of every model an installer can pull (registry.ollama.ai manifests, December 2026), in GB.
MODEL_GB = {'gemma4:26b': 18.7, 'qwen3-coder:30b': 18.6, 'gemma4:12b': 8.0, 'llama3.1:8b': 4.9,
            'llama3.2:3b': 2.0, 'llama3.2:1b': 1.3, 'qwen2.5:0.5b': 0.4, 'smollm2:135m': 0.3}


class ModelSizeTests(unittest.TestCase):
    """The model sizes the site states cover what each installer can really download."""

    def fact_range(self, key):
        with open(os.path.join(ROOT, 'assets', 'facts.json'), encoding='utf-8') as f:
            lo, hi = json.load(f)[key].split('\u2013')
        return float(lo), float(hi)

    def models(self, script, pattern):
        with open(os.path.join(ROOT, script), encoding='utf-8') as f:
            found = set(re.findall(pattern, f.read()))
        self.assertTrue(found, script)
        unknown = found - set(MODEL_GB)
        self.assertFalse(unknown, '%s pulls %s: add its size to MODEL_GB' % (script, unknown))
        return [MODEL_GB[m] for m in found]

    def assertCovers(self, key, sizes):
        lo, hi = self.fact_range(key)
        self.assertLessEqual(lo, min(sizes), key)
        self.assertGreaterEqual(round(hi), round(max(sizes)), '%s says up to %s GB; the installer can pull %s GB' % (key, hi, max(sizes)))

    def test_each_install_panel_states_its_own_installers_range(self):
        self.assertCovers('model_gb_mac', self.models('mac-setup.sh', r'MODEL="([a-z0-9.:-]+)"'))
        self.assertCovers('model_gb_windows', self.models('windows-setup.ps1', r'\$Model = "([a-z0-9.:-]+)"'))
        self.assertCovers('model_gb_pi', self.models('pi-setup.sh', r'MODEL="([a-z0-9.:-]+)"'))
        with open(os.path.join(ROOT, 'install.html'), encoding='utf-8') as f:
            html = f.read()
        for panel, key in (('mac', 'model_gb_mac'), ('windows', 'model_gb_windows'), ('pi', 'model_gb_pi')):
            body = html[html.index('<section class="inst-panel" id="%s">' % panel):]
            body = body[:body.index('</section>')]
            self.assertIn('<span data-fact="%s">' % key, body, panel)

    def test_home_states_the_largest_any_installer_pulls(self):
        self.assertEqual(self.fact_range('model_gb'), self.fact_range('model_gb_mac'))
        with open(os.path.join(ROOT, 'home.html'), encoding='utf-8') as f:
            home = f.read()
        self.assertIn('<span data-fact="model_gb">', home)
        self.assertNotIn('small AI model', home)


class GuideIndexTests(unittest.TestCase):
    """search/guide-chunks.js puts the site's own guides in front of Bunker Bot."""

    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('guides', os.path.join(ROOT, 'pdfs', 'guides.py'))
        cls.guides = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.guides)
        with open(os.path.join(ROOT, 'search', 'guide-chunks.js'), encoding='utf-8') as f:
            src = f.read()
        cls.index = json.loads(src[src.index('= ') + 2:src.rindex(';')])

    def test_every_guide_is_indexed_and_links_to_a_real_section(self):
        chunks = self.index['chunks']
        pages = {c['u'].split('#')[0] for c in chunks}
        self.assertEqual(pages, {'sections/' + f for f in os.listdir(os.path.join(ROOT, 'sections')) if f.endswith('.html')})
        for c in chunks:
            page, _, anchor = c['u'].partition('#')
            if anchor:
                with open(os.path.join(ROOT, page), encoding='utf-8') as f:
                    self.assertIn('id="%s"' % anchor, f.read(), c['u'])
            self.assertTrue(c['s'] and c['t'], c['u'])

    def test_index_is_current_with_the_guides(self):
        import glob, hashlib
        chunks = [c for f in sorted(glob.glob(os.path.join(ROOT, 'sections', '*.html'))) for c in self.guides.chunk_guide(f)]
        digest = hashlib.sha256(json.dumps(chunks, sort_keys=True).encode()).hexdigest()[:16]
        self.assertEqual(digest, self.index['hash'], 'a guide changed: run python3 pdfs/guides.py')

    def test_embeddings_cover_every_passage(self):
        import base64
        ix = self.index
        self.assertIn('emb', ix, 'built without Ollama: run python3 pdfs/guides.py with nomic-embed-text')
        self.assertEqual(len(base64.b64decode(ix['emb'])), len(ix['chunks']) * ix['dims'])
        with open(os.path.join(ROOT, 'search', 'pdf-embeddings.json'), encoding='utf-8') as f:
            books = json.load(f)
        self.assertEqual((ix['model'], ix['dims'], ix['queryPrefix']), (books['model'], books['dims'], books['queryPrefix']))


class TextFixTests(unittest.TestCase):
    """pdfs/textfix.py: Where There Is No Dentist's text layer reads the fraction glyphs
    as "112"/"114"/"314" ("inject epinephrine: 112 ml for adults"); the index is fixed."""

    def test_no_fraction_ocr_errors_left_in_the_index(self):
        with open(os.path.join(ROOT, 'search', 'pdf-chunks.json'), encoding='utf-8') as f:
            chunks = json.load(f)['chunks']
        bad = re.compile(r'\b(112|114|314)\s+(as much|ml|tab|tablets?|cm|a turn|of a cartridge|of the length|cups?)\b'
                         r'|\b1 1[24] (ml|of a cartridge)\b|\b\d ?% ml\b|\brn[lg]\b|\b112 ?%')
        found = [(c['p'], m.group(0)) for c in chunks if c['s'].startswith('Where There Is No Dentist')
                 for m in bad.finditer(c['t'])]
        self.assertEqual(found, [], 'run python3 pdfs/textfix.py, then pdfs/embed.py --rows for the rows it prints')
        epi = [c['t'] for c in chunks if c['s'].startswith('Where There Is No Dentist') and c['p'] == 175]
        self.assertTrue(any('inject epinephrine: 1/2 ml for adults or 1/4 ml for children' in t for t in epi))
        # p.98 antibiotic table (page image): children under 25 kg. take 4 tablets (1000 mg.)
        # of penicillin, 2 tablets (500 mg.) of erythromycin, as the first dose
        abx = ' '.join(c['t'] for c in chunks if c['s'].startswith('Where There Is No Dentist') and c['p'] in (97, 98))
        self.assertIn('Children under 25 kg. 4 tablets (1000 mg.)', abx)
        self.assertIn('Children under 25 kg. 2 tablets (500 mg.)', abx)
        self.assertNotRegex(abx, r'\(1 mg\.\)|kg\. tablets|\(1 2 doses\)')

    def test_fixes_are_idempotent_and_leave_page_numbers_alone(self):
        spec = importlib.util.spec_from_file_location('textfix', os.path.join(ROOT, 'pdfs', 'textfix.py'))
        tf = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(tf)
        fn = 'where-there-is-no-dentist.pdf'
        for raw, want in [('inject epinephrine: 112 ml for adults or 114 ml for children', 'inject epinephrine: 1/2 ml for adults or 1/4 ml for children'),
                          ('Inject 1 % ml of local anesthetic (314 of a cartridge)', 'Inject 1 1/2 ml of local anesthetic (3/4 of a cartridge)'),
                          ('Inject 1 12 ml of local anesthetic (1 14 of a cartridge)', 'Inject 1/2 ml of local anesthetic (1/4 of a cartridge)'),
                          ('tetanus (page 1 12) or hepatitis', 'tetanus (page 1 12) or hepatitis'),
                          ('Tetanus (p. 112), a more serious problem', 'Tetanus (p. 112), a more serious problem'),
                          ('Children under 25 kg. 4 tablets (1 mg.) Then every 6 hours for 3 days (1 2 doses)',
                           'Children under 25 kg. 4 tablets (1000 mg.) Then every 6 hours for 3 days (12 doses)'),
                          ('Children under 25 kg. tablets (500 mg.) Then', 'Children under 25 kg. 2 tablets (500 mg.) Then')]:
            self.assertEqual(tf.fix(fn, raw), want)
            self.assertEqual(tf.fix(fn, want), want)


if __name__ == '__main__':
    unittest.main()
