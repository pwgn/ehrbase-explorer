import { describe, expect, it } from 'vitest'
import type { WebTemplateNode } from '../api/ehrbase'
import { aqlString, buildAql, buildFieldTree, fieldTitle, filterFieldTree, type FieldNode } from './fieldTree'
import problemList from './fixtures/problem-list.wt.json'
import vitalSigns from './fixtures/vital-signs.wt.json'

const VITALS = vitalSigns.templateId
const vitalsTree = buildFieldTree(vitalSigns.tree)
const problemTree = buildFieldTree(problemList.tree)

const flatten = (nodes: FieldNode[]): FieldNode[] => nodes.flatMap((n) => [n, ...flatten(n.children)])
const field = (nodes: FieldNode[], key: string) => {
  const found = flatten(nodes).find((n) => n.key === key)
  if (!found) throw new Error(`no field ${key}`)
  return found
}

const node = (id: string, rmType: string, extra: Partial<WebTemplateNode> = {}): WebTemplateNode => ({
  id,
  name: id,
  rmType,
  min: 0,
  max: 1,
  ...extra,
})

describe('buildFieldTree', () => {
  it('lists the context and the template sections, without RM bookkeeping', () => {
    expect(vitalsTree.map((n) => n.key)).toEqual(['context', 'vital_signs'])
    expect(field(vitalsTree, 'vital_signs').children.map((n) => n.label)).toEqual([
      'Respirations',
      'Pulse/Heart beat',
      'Body temperature',
      'AVPU',
      'Blood Pressure',
      'Indirect Oximetry',
      'NEWS (UK RCP)',
      'Clinical Synopsis',
    ])
    const ids = flatten(vitalsTree).map((n) => n.key.split('/').at(-1)!)
    for (const hidden of ['language', 'encoding', 'subject', 'composer', 'category', 'territory']) {
      expect(ids).not.toContain(hidden)
    }
    expect(ids.filter((id) => id.startsWith('_'))).toEqual([])
  })

  it('describes a value field', () => {
    expect(field(vitalsTree, 'vital_signs/pulse_heart_beat/heart_rate')).toMatchObject({
      label: 'Heart Rate',
      rmType: 'DV_QUANTITY',
      entryLabel: 'Pulse/Heart beat',
      selectable: true,
      repeatable: false,
      repeats: false,
      children: [],
    })
    expect(field(vitalsTree, 'vital_signs/pulse_heart_beat/heart_rate').aqlPath).toMatch(
      /^\/content\[openEHR-EHR-SECTION\.vital_signs\.v1\]\/items\[openEHR-EHR-OBSERVATION\.pulse\.v1\]\/.*\/value$/,
    )
  })

  it('keeps only branches that lead to a selectable value', () => {
    for (const n of flatten([...vitalsTree, ...problemTree])) {
      if (n.children.length === 0) expect(n.selectable, n.key).toBe(true)
      if (n.selectable) expect(n.rmType, n.key).toMatch(/^DV_/)
    }
  })

  it('takes the entry label from the nearest non-section ancestor', () => {
    expect(field(vitalsTree, 'vital_signs/respirations/inspired_oxygen/percent_o2').entryLabel).toBe('Respirations')
    expect(field(vitalsTree, 'context/start_time').entryLabel).toBe('Context')
  })

  it('marks repeatable entries, and everything below them as repeating', () => {
    const problem = field(problemTree, 'problems_and_issues/problem_diagnosis')
    expect(problem).toMatchObject({ repeatable: true, repeats: true })
    for (const child of problem.children) expect(child).toMatchObject({ repeatable: false, repeats: true })
    expect(field(problemTree, 'problems_and_issues')).toMatchObject({ repeatable: false, repeats: false })
  })

  it('labels each data type of a choice element', () => {
    const root = node('t', 'COMPOSITION', {
      children: [
        node('result', 'ELEMENT', {
          localizedName: 'Result',
          children: [
            node('quantity_value', 'DV_QUANTITY', { aqlPath: '/a/value' }),
            node('text_value', 'DV_TEXT', { aqlPath: '/a/value' }),
          ],
        }),
      ],
    })
    expect(flatten(buildFieldTree(root)).map((n) => n.label)).toEqual(['Result', 'Result (quantity)', 'Result (text)'])
  })

  it('skips values without an AQL path and RM types it can’t query', () => {
    const root = node('t', 'COMPOSITION', {
      children: [
        node('no_path', 'DV_TEXT'),
        node('who', 'PARTY_PROXY', { aqlPath: '/p' }),
        node('ok', 'DV_TEXT', { aqlPath: '/ok/value' }),
      ],
    })
    expect(buildFieldTree(root).map((n) => n.key)).toEqual(['ok'])
  })
})

describe('filterFieldTree', () => {
  it('keeps matches and the ancestors leading to them', () => {
    const result = filterFieldTree(vitalsTree, 'STOLIC')
    expect(flatten(result).map((n) => n.key)).toEqual([
      'vital_signs',
      'vital_signs/blood_pressure',
      'vital_signs/blood_pressure/systolic',
      'vital_signs/blood_pressure/diastolic',
    ])
  })

  it('keeps all of a matching node’s children', () => {
    const [section] = filterFieldTree(vitalsTree, 'blood pressure')
    expect(section.children.map((n) => n.key)).toEqual(['vital_signs/blood_pressure'])
    expect(section.children[0].children).toHaveLength(3)
  })

  it('returns the tree unchanged for a blank query, and nothing for no match', () => {
    expect(filterFieldTree(vitalsTree, '  ')).toBe(vitalsTree)
    expect(filterFieldTree(vitalsTree, 'no such field')).toEqual([])
  })
})

describe('fieldTitle', () => {
  it('prefixes the entry label unless the label already starts with it', () => {
    expect(fieldTitle(field(vitalsTree, 'vital_signs/blood_pressure/systolic'))).toBe('Blood Pressure › Systolic')
    expect(fieldTitle(field(vitalsTree, 'context'))).toBe('Context')
    expect(fieldTitle(field(problemTree, 'problems_and_issues/problem_diagnosis/problem_diagnosis_name'))).toBe(
      'Problem/Diagnosis name',
    )
  })
})

describe('aqlString', () => {
  it('quotes and escapes', () => {
    expect(aqlString('plain')).toBe("'plain'")
    expect(aqlString("O'Brien")).toBe("'O\\'Brien'")
    expect(aqlString('back\\slash')).toBe("'back\\\\slash'")
    expect(aqlString("\\'")).toBe("'\\\\\\''")
  })
})

describe('buildAql', () => {
  const heartRate = field(vitalsTree, 'vital_signs/pulse_heart_beat/heart_rate')
  const spo2 = field(vitalsTree, 'vital_signs/indirect_oximetry/spo2')
  const score = field(vitalsTree, 'vital_signs/news_uk_rcp/total_score')

  it('starts from the composition, one column per plain value', () => {
    expect(buildAql(VITALS, [heartRate, spo2, score])).toBe(`SELECT
  e/ehr_status/subject/external_ref/id/value AS subject_id,
  c/context/start_time/value AS start_time,
  c${heartRate.aqlPath}/magnitude AS pulse_heart_beat_heart_rate,
  c${heartRate.aqlPath}/units AS pulse_heart_beat_heart_rate_unit,
  c${spo2.aqlPath}/numerator AS indirect_oximetry_spo2,
  c${spo2.aqlPath}/denominator AS indirect_oximetry_spo2_denominator,
  c${score.aqlPath}/magnitude AS news_uk_rcp_total_score
FROM EHR e CONTAINS COMPOSITION c
WHERE c/archetype_details/template_id/value = 'IDCR - Vital Signs Encounter.v1'
ORDER BY c/context/start_time/value DESC`)
  })

  // A synthetic field of the given type, to check the columns it adds.
  const columnsFor = (rmType: string, label = 'Value', entryLabel = 'Entry') =>
    buildAql('T', [{ key: 'k', label, rmType, aqlPath: '/p', entryLabel, selectable: true, repeatable: false, repeats: false, children: [] }])
      .split('\n')
      .slice(3, -3)
      .map((line) => line.trim().replace(/,$/, ''))

  it.each([
    ['DV_TEXT', ['c/p/value AS entry_value']],
    ['DV_CODED_TEXT', ['c/p/value AS entry_value']],
    ['DV_DATE_TIME', ['c/p/value AS entry_value']],
    ['DV_ORDINAL', ['c/p/value AS entry_value', 'c/p/symbol/value AS entry_value_symbol']],
    ['DV_STATE', ['c/p/value/value AS entry_value']],
    ['DV_IDENTIFIER', ['c/p/id AS entry_value']],
    ['DV_MULTIMEDIA', ['c/p/uri/value AS entry_value']],
    ['DV_INTERVAL<DV_QUANTITY>', ['c/p AS entry_value']],
  ])('%s → %j', (rmType, columns) => {
    expect(columnsFor(rmType)).toEqual(columns)
  })

  it('makes aliases valid identifiers', () => {
    expect(columnsFor('DV_TEXT', 'SpO₂ (%)', 'Pulse/Heart beat')).toEqual(['c/p/value AS pulse_heart_beat_spo'])
    expect(columnsFor('DV_TEXT', '24h total', '24h total')).toEqual(['c/p/value AS _24h_total'])
  })

  it('numbers aliases that would clash, including with the fixed columns', () => {
    const time = field(vitalsTree, 'context/start_time')
    const columns = buildAql(VITALS, [time, heartRate, heartRate]).split('\n')
    expect(columns.filter((l) => / AS /.test(l)).map((l) => l.split(' AS ')[1].replace(/,$/, ''))).toEqual([
      'subject_id',
      'start_time',
      'context_start_time',
      'pulse_heart_beat_heart_rate',
      'pulse_heart_beat_heart_rate_unit',
      'pulse_heart_beat_heart_rate_2',
      'pulse_heart_beat_heart_rate_unit_2',
    ])
  })

  it('numbers a field alias that clashes with a fixed column', () => {
    expect(columnsFor('DV_TEXT', 'Start time', 'Start time')).toEqual(['c/p/value AS start_time_2'])
  })

  it('escapes the template id', () => {
    expect(buildAql("it's", [])).toContain("template_id/value = 'it\\'s'")
  })
})
