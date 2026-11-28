import { describe, expect, it } from 'vitest'
import type { WebTemplateNode } from '../api/ehrbase'
import { toSections, type Section } from './flat'
import problemListFlat from './fixtures/problem-list.flat.json'
import problemList from './fixtures/problem-list.wt.json'
import vitalSignsFlat from './fixtures/vital-signs.flat.json'
import vitalSigns from './fixtures/vital-signs.wt.json'

// Section → entry → "label=value" lines, to compare whole documents at a glance.
const outline = (sections: Section[]) =>
  sections.map((s) => ({
    section: s.label,
    entries: s.entries.map((e) => [e.label, ...e.fields.map((f) => `${f.label}=${f.value}`)]),
  }))

const node = (id: string, rmType: string, extra: Partial<WebTemplateNode> = {}): WebTemplateNode => ({
  id,
  name: id,
  rmType,
  min: 0,
  max: 1,
  ...extra,
})

describe('toSections', () => {
  it('renders a vital signs composition in template order, with formatted values', () => {
    expect(outline(toSections(vitalSignsFlat, vitalSigns.tree))).toEqual([
      { section: 'Document', entries: [['Context', 'Start time=2026-02-20 21:49', 'Setting=other care']] },
      {
        section: 'Vital signs',
        entries: [
          ['Respirations', 'Rate=21 /min', 'Time=2026-02-20 21:49'],
          ['Pulse/Heart beat', 'Heart Rate=88 /min', 'Time=2026-02-20 21:49'],
          ['Body temperature', 'Temperature=37.8 °C', 'Time=2026-02-20 21:49'],
          ['AVPU', 'AVPU Observation=Alert', 'Time=2026-02-20 21:49'],
          ['Blood Pressure', 'Systolic=169 mmHg', 'Diastolic=103 mmHg', 'Time=2026-02-20 21:49'],
          ['Indirect Oximetry', 'SpO2=98 %', 'Time=2026-02-20 21:49'],
          ['NEWS (UK RCP)', 'Total score=0', 'Time=2026-02-20 21:49'],
        ],
      },
    ])
  })

  it('leaves out RM bookkeeping (language, encoding, composer, _uid, …)', () => {
    const keys = toSections(vitalSignsFlat, vitalSigns.tree).flatMap((s) =>
      s.entries.flatMap((e) => e.fields.map((f) => f.key)),
    )
    expect(keys).toHaveLength(17)
    expect(keys.filter((k) => /language|encoding|composer|category|territory|\/_/.test(k))).toEqual([])
  })

  it('numbers repeated entries', () => {
    const [document, problems] = toSections(problemListFlat, problemList.tree)
    expect(document.label).toBe('Document')
    expect(problems.label).toBe('Problems and issues')
    expect(problems.entries.map((e) => [e.label, e.fields[0].value])).toEqual([
      ['Problem/Diagnosis', 'Asthma'],
      ['Problem/Diagnosis #2', 'Osteoarthritis of knee'],
      ['Problem/Diagnosis #3', 'Essential hypertension'],
      ['Problem/Diagnosis #4', 'Vitamin D deficiency'],
    ])
    expect(problems.entries[0].fields.map((f) => f.label)).toEqual([
      'Problem/Diagnosis name',
      'Clinical description',
      'Date/time of onset',
      'Last updated',
    ])
    expect(problems.entries[0].fields[2].value).toBe('2014-11-23')
  })

  it('sorts repeats by number, not as text', () => {
    const flat = Object.fromEntries(
      [10, 2, 0, 1].map((i) => [`problem_list/problems_and_issues/problem_diagnosis:${i}/problem_diagnosis_name`, `P${i}`]),
    )
    const [problems] = toSections(flat, problemList.tree)
    expect(problems.entries.map((e) => e.fields[0].value)).toEqual(['P0', 'P1', 'P2', 'P10'])
  })

  // A small template: section → observation → event → choice element and a cluster.
  const root = node('report', 'COMPOSITION', {
    children: [
      node('results', 'SECTION', {
        localizedName: 'Results',
        children: [
          node('lab', 'SECTION', {
            localizedName: 'Lab',
            children: [
              node('test', 'OBSERVATION', {
                localizedName: 'Test',
                children: [
                  node('any_event', 'EVENT', {
                    max: -1,
                    children: [
                      node('result', 'ELEMENT', {
                        localizedName: 'Result',
                        children: [node('quantity_value', 'DV_QUANTITY', { inContext: true })],
                      }),
                      node('detail', 'CLUSTER', {
                        localizedName: 'Detail',
                        max: -1,
                        children: [node('note', 'DV_TEXT', { localizedName: 'Note' })],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  })

  it('nests sections, and skips events and choice nodes in field labels, keeping their numbers', () => {
    const flat = {
      'report/results/lab/test/any_event:0/result/quantity_value|magnitude': 5.2,
      'report/results/lab/test/any_event:0/result/quantity_value|unit': 'mmol/L',
      'report/results/lab/test/any_event:1/result/quantity_value|magnitude': 5.6,
      'report/results/lab/test/any_event:1/result/quantity_value|unit': 'mmol/L',
      'report/results/lab/test/any_event:0/detail:1/note': 'second',
      'report/results/lab/test/any_event:0/detail:0/note': 'first',
    }
    expect(outline(toSections(flat, root))).toEqual([
      {
        section: 'Results › Lab',
        entries: [
          [
            'Test',
            'Result=5.2 mmol/L',
            'Detail › Note=first',
            'Detail #2 › Note=second',
            'Result #2=5.6 mmol/L',
          ],
        ],
      },
    ])
  })

  it('humanizes paths the template doesn’t know, and puts them last', () => {
    const flat = {
      'report/results/lab/extra_thing/some_value': 'x',
      'report/results/lab/test/any_event:0/result/quantity_value|magnitude': 1,
    }
    expect(outline(toSections(flat, root))).toEqual([
      { section: 'Results › Lab', entries: [['Test', 'Result=1'], ['Extra thing', 'Some value=x']] },
    ])
  })

  it.each([
    [{ '|magnitude': 3, '|unit': 'Cel' }, '3 °C'],
    [{ '|magnitude': 3 }, '3'],
    [{ '|numerator': 98, '|denominator': 100 }, '98 %'],
    [{ '|numerator': 1, '|denominator': 3 }, '1 / 3'],
    [{ '|value': 'Alert', '|code': 'at0005', '|terminology': 'local' }, 'Alert'],
    [{ '': true }, 'Yes'],
    [{ '': '2026-02-20T00:00:00Z' }, '2026-02-20'],
    [{ '|id': 'X1', '|issuer': 'NHS', '|code': 'c' }, 'id: X1, issuer: NHS'],
  ])('formats %j as %j', (attributes, text) => {
    const flat = Object.fromEntries(Object.entries(attributes).map(([suffix, v]) => [`report/value${suffix}`, v]))
    const [section] = toSections(flat, node('report', 'COMPOSITION'))
    expect(section.entries[0].fields[0].value).toBe(text)
  })

  it('returns nothing for an empty composition', () => {
    expect(toSections({}, vitalSigns.tree)).toEqual([])
  })
})
