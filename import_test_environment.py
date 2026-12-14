"""Import an xlsx portfolio file into public/enriched_publications.json as dataset 'test-environment'.

Usage: python import_test_environment.py <file.xlsx> [--tag dataset-tag] [--dry]
Zipcode / territory / CRM institute are looked up from existing records (by last author institute, then city).
"""
import collections
import json
import re
import sys

import openpyxl

PATH = 'public/enriched_publications.json'
TAG = sys.argv[sys.argv.index('--tag') + 1] if '--tag' in sys.argv else 'test-environment'


def norm(s):
    return re.sub(r'[^a-z0-9 ]', '', (s or '').lower()).strip()


def snake(s):
    return re.sub(r'[^a-z0-9]+', '_', s.strip().lower()).strip('_')


def country_of(v):
    v = (v or '').strip()
    return 'the Netherlands' if v in ('Netherlands', 'the Netherlands') else v


def department_from(raw):
    first = (raw or '').split(',')[0].strip()
    return first if re.match(r'(department|dept)\b', first, re.I) else 'General'


PORTFOLIO_TAGS = {
    'sample preparation': 'tissue digestion',
    'cell separation': 'cell separation',
    'flow cytometry': 'cell analysis',
    'clinical': 'clinical',
}


def tags_from(portfolio):
    found = [t for k, t in PORTFOLIO_TAGS.items() if k in (portfolio or '').lower()]
    # the file is a microbeads portfolio, so records without a mapped portfolio count as cell separation
    return list(dict.fromkeys(found)) or ['cell separation']


def main():
    xlsx = sys.argv[1]
    dry = '--dry' in sys.argv
    data = json.load(open(PATH, encoding='utf-8'))
    data = [p for p in data if p.get('dataset_tag') != TAG]

    by_inst = collections.defaultdict(collections.Counter)
    by_city = collections.defaultdict(collections.Counter)
    for p in data:
        if not p.get('zipcode') or not p.get('territory'):
            continue
        country = country_of(p.get('last_author_country') or p.get('lastauthorcountry'))
        val = (p.get('crm_level_1'), p['zipcode'], p['territory'], country)
        by_inst[norm(p.get('last_author_institute'))][val] += 1
        by_inst[norm(p.get('crm_level_1'))][val] += 1
        city = norm(p.get('last_author_city') or p.get('lastauthorcity'))
        by_city[(city, country)][val] += 1

    ws = openpyxl.load_workbook(xlsx, data_only=True).active
    rows = list(ws.iter_rows(values_only=True))
    header = [snake(str(h)) for h in rows[0]]
    out, unmatched = [], []
    for r in rows[1:]:
        rec = {k: (None if v in ('', None, 'None') else v) for k, v in zip(header, r)}
        if not rec.get('title'):
            continue
        country = country_of(rec.get('last_author_country'))
        inst = rec.get('last_author_institute')
        city = norm(rec.get('last_author_city'))
        cands = by_inst.get(norm(inst)) or by_city.get((city, country))
        if cands:
            crm1, zipcode, territory, _ = cands.most_common(1)[0][0]
            rec['zipcode'] = zipcode
            rec['territory'] = territory
            rec['crm_level_1'] = crm1 if norm(inst) in by_inst else inst
        else:
            unmatched.append((inst, rec.get('last_author_city'), country))
            continue
        rec['crm_level_3'] = rec.get('crm_level_3') or department_from(rec.get('raw_affiliation'))
        rec['last_author_country'] = country
        rec['dataset_tag'] = TAG
        rec['tags'] = tags_from(rec.get('miltenyi_portfolio'))
        for k in ('year', 'pmid'):
            if isinstance(rec.get(k), str) and rec[k].isdigit():
                rec[k] = int(rec[k])
        out.append(rec)

    print('imported', len(out), 'unmatched', len(unmatched))
    for u in unmatched:
        print('  unmatched:', u)
    if not dry:
        json.dump(data + out, open(PATH, 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    main()


