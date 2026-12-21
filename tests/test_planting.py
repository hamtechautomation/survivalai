"""Runs the tools.html planting calendar's own code in Node and checks the advice
is sane for UK gardens: no tender crops outdoors in March, tender crops outdoors
from May, tomatoes started indoors in February-March.

    python3 -m unittest tests/test_planting.py
"""
import json, os, re, shutil, subprocess, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TENDER = ('Bush Beans', 'Pole Beans', 'Sweetcorn', 'Squash/courgette', 'Cucumber', 'Melons',
          'Sweet Potatoes', 'Basil')

# A tiny DOM: getElementById returns a stub whose value we set; the page's
# script runs unchanged inside a vm context and we read what it writes.
HARNESS = r'''
const vm = require('vm');
const src = require('fs').readFileSync(0, 'utf8');
const els = {};
const el = id => els[id] || (els[id] = {id, value: '', textContent: '', innerHTML: '', style: {}, appendChild() {}});
const ctx = {document: {getElementById: el, createElement: () => ({}), querySelectorAll: () => []},
             window: {addEventListener() {}}, localStorage: {getItem: () => null, setItem() {}},
             console};
vm.createContext(ctx);
vm.runInContext(src, ctx);
const out = {};
const ZONES = JSON.parse(process.argv[1]);
for (const zone of ZONES) {
  out[zone] = {};
  for (let m = 1; m <= 12; m++) {
    el('pl-zone').value = zone; el('pl-month').value = String(m);
    vm.runInContext('calcPlanting()', ctx);
    out[zone][m] = {direct: el('pl-direct').textContent, indoor: el('pl-indoor').textContent};
  }
}
el('pl-zone').value = process.argv[2];
vm.runInContext('renderYearTable()', ctx);
out.yearRows = (el('pl-year-body').innerHTML.match(/<tr>/g) || []).length;
console.log(JSON.stringify(out));
'''


@unittest.skipUnless(shutil.which('node'), 'node not installed')
class PlantingCalendar(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(ROOT, 'tools.html'), encoding='utf-8') as f:
            html = f.read()
        m = re.search(r'<script>\s*(/\* ===== TOOL 6: PLANTING CALENDAR.*?)</script>', html, re.S)
        cls.html = html
        # the select's real options, in page order, and the default
        sel = html[html.index('<select id="pl-zone"'):]
        sel = sel[:sel.index('</select>')]
        cls.zones = re.findall(r'<option value="([^"]+)"', sel)
        cls.default = re.search(r'<option value="([^"]+)" selected', sel).group(1)
        r = subprocess.run(['node', '-e', HARNESS, json.dumps(cls.zones), cls.default], input=m.group(1),
                           capture_output=True, text=True, timeout=30)
        if r.returncode:
            raise AssertionError(r.stderr)
        cls.res = json.loads(r.stdout)

    def crops(self, zone, month, kind):
        return self.res[zone][str(month)][kind]

    def test_options_are_uk_rhs_ratings(self):
        self.assertEqual(self.zones, ['H3', 'H4', 'H5', 'H6', 'H7'])
        self.assertEqual(self.default, 'H4')

    def test_no_tender_crops_outdoors_before_may(self):
        for zone in self.zones:
            for month in (1, 2, 3, 4):
                direct = self.crops(zone, month, 'direct')
                for crop in TENDER:
                    self.assertNotIn(crop, direct, f'{zone} month {month}: {direct}')

    def test_tender_crops_outdoors_from_may_at_default(self):
        may = self.crops(self.default, 5, 'direct')
        for crop in ('Bush Beans', 'Sweetcorn', 'Squash/courgette', 'Basil'):
            self.assertIn(crop, may)

    def test_tomatoes_start_indoors_february_or_march(self):
        for zone in self.zones:
            months = [m for m in range(1, 13) if 'Tomatoes' in self.crops(zone, m, 'indoor')]
            self.assertTrue(months and set(months) <= {2, 3, 4}, f'{zone}: tomatoes indoors in {months}')
        self.assertIn('Tomatoes', self.crops(self.default, 2, 'indoor') + self.crops(self.default, 3, 'indoor'))
        self.assertNotIn('Tomatoes', self.crops(self.default, 1, 'indoor'))

    def test_hardy_crops_early(self):
        self.assertIn('Peas', self.crops(self.default, 3, 'direct'))

    def test_year_table_renders_every_crop(self):
        self.assertEqual(self.res['yearRows'], self.html.count("{name:'", self.html.index('const CROPS'),
                                                               self.html.index('];', self.html.index('const CROPS'))))


if __name__ == '__main__':
    unittest.main()
