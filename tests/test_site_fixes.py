"""Checks for the site-fixes batch: UK units and sources on tools.html, CRLF for
batch files, and small consistency fixes between pages.

    python3 -m unittest tests/test_site_fixes.py
"""
import os, re, subprocess, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(path):
    with open(os.path.join(ROOT, path), encoding='utf-8') as f:
        return f.read()


def text(html):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html))


class ToolsAreUK(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = read('tools.html')
        # what a visitor sees or the code runs: no HTML or JS comments (those cite the old US figures)
        cls.live = re.sub(r'<!--.*?-->|/\*.*?\*/', '', cls.html, flags=re.S)

    def test_no_us_radio_presets(self):
        for us in ('NOAA', 'FRS', 'GMRS', 'MURS', '146.520', '446.000', '462.', '906.875',
                   'Military', '243.000', 'REACT'):
            self.assertNotIn(us, self.html, us)

    def test_radio_presets_come_from_the_radio_guide(self):
        guide = text(read('sections/signals-radio.html'))
        block = self.html[self.html.index('const DEFAULT_FREQS'):]
        block = block[:block.index('];')]
        freqs = re.findall(r"freq:'([^']+)'", block)
        self.assertGreaterEqual(len(freqs), 10)
        for f in freqs:
            for n in re.findall(r'\d+\.\d+', f):
                self.assertTrue(n in guide, f'{n} (from {f}) is not in sections/signals-radio.html')
        for must in ('145.500', '156.800', '446.00625', '27.68125'):
            self.assertIn(must, block)
        self.assertIn('Licence needed to transmit', block)

    def test_firewood_metric(self):
        self.assertNotRegex(self.live.replace('a US cord is 3.62 m³', ''), r'\bcords?\b')
        self.assertNotIn('BTU', self.live.split('<!-- site:footer')[0].replace('Same model', ''))
        self.assertIn('Area to heat (m²)', self.html)
        self.assertIn('(°C)', self.html)
        self.assertIn('KG_PER_STACKED_M3=501', self.html)  # 4,000 lb × 0.4536 / 3.62 m³
        self.assertNotIn("lb/day", self.html)

    def test_food_in_kcal_per_kg(self):
        self.assertNotIn('Cal/lb', self.html)
        self.assertNotIn("' lbs", self.html)
        self.assertIn('kcal/kg', self.html)
        self.assertIn("{name:'White Rice',    kpk:3600}", self.html)  # 1,633 kcal/lb × 2.2046
        self.assertIn('MIX_KCAL_PER_KG = 3638', self.html)          # 1,650 kcal/lb × 2.2046

    def test_water_and_crops_metric(self):
        for us in ("' gal'", 'gallons', 'sq ft', 'inches', '(ft)', '" between plants', '°F', 'Zucchini', ' lb/plant'):
            self.assertNotIn(us, self.live, us)

    def test_rhs_ratings_replace_usda_zones(self):
        self.assertNotIn('USDA Zone', self.html)
        self.assertNotIn('Midwest', self.html)
        sel = self.html[self.html.index('<select id="pl-zone"'):]
        sel = sel[:sel.index('</select>')]
        self.assertEqual(re.findall(r'<option value="(H\d)"', sel), ['H3', 'H4', 'H5', 'H6', 'H7'])
        self.assertIn('<option value="H4" selected>', sel)
        self.assertIn('rhs-hardiness-rating', self.html)
        # frost timing is a UK last-frost month per rating, not a US zone table
        self.assertIn('const FROST_LAST = {H3:4.25,H4:4.5,H5:4.75,H6:5,H7:5.25};', self.html)
        self.assertNotIn('FROST_FIRST', self.html)
        self.assertIn('Check your last frost date', self.html)
        self.assertIn("note:'Perennial (RHS H4); slow from seed'", self.html)
        # behaviour is checked by tests/test_planting.py

    def test_radio_listening_wording(self):
        self.assertIn('Listening to these is legal', self.html)


class BatchFilesAreCRLF(unittest.TestCase):
    def test_gitattributes_rule(self):
        self.assertIn('*.bat text eol=crlf', read('.gitattributes').splitlines())
        out = subprocess.run(['git', 'check-attr', 'eol', '--', 'start.bat'], cwd=ROOT,
                             capture_output=True, text=True).stdout
        self.assertTrue(out.strip().endswith('eol: crlf'), out)

    def test_start_bat_checked_out_with_crlf(self):
        with open(os.path.join(ROOT, 'start.bat'), 'rb') as f:
            data = f.read()
        self.assertGreater(data.count(b'\r\n'), 50)
        self.assertEqual(data.count(b'\n'), data.count(b'\r\n'), 'start.bat has bare LF line endings')


class Consistency(unittest.TestCase):
    def test_bleach_wait_matches_water_systems(self):
        self.assertIn('Wait 30 minutes before drinking (60 if cold or cloudy)', text(read('sections/build-water.html')))
        self.assertIn('<td>30 min (60 if cold or cloudy)</td>', read('quick-reference.html'))

    def test_small_model_size(self):
        html = read('bunker-bot-prompt.html')
        self.assertRegex(html, r'<code>llama3\.1:8b</code></td>\s*<td>4\.9 GB</td>')

    def test_cards_description_says_card(self):
        for f in ('cards.html', 'tools/seo.py', 'llms.txt'):
            self.assertNotIn('cardstock', read(f), f)
        self.assertIn('Print on card, cut out', read('cards.html'))


class Cosmetic(unittest.TestCase):
    def test_install_footer_matches_content_column(self):
        html = read('install.html')
        self.assertIn('.inst { max-width: 780px;', html)
        self.assertIn('.site-footer .footer-inner { max-width: 780px;', html)

    def test_library_search_hint_is_short(self):
        ph = re.search(r'id="lib-q" placeholder="([^"]+)"', read('index.html')).group(1)
        self.assertLessEqual(len(ph), 34, ph)  # fits a 390 px phone without clipping

    def test_water_treatment_table(self):
        html = read('sections/field-water.html')
        i = html.index('id="treat"')
        table = html[i:html.index('</table>', i)]
        self.assertIn('<table class="tbl-compare">', table)
        self.assertGreaterEqual(table.count('<span class="sr-only">Yes</span>'), 20)
        self.assertGreaterEqual(table.count('<span class="sr-only">No</span>'), 10)
        self.assertIn('table.tbl-compare', read('assets/css/style.css'))


if __name__ == '__main__':
    unittest.main()
