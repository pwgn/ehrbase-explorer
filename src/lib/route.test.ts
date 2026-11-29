import { describe, expect, it } from 'vitest'
import type { Location } from '../views/location'
import { parseHash, toHash, type Route } from './route'

const browse = (location: Location): Route => ({ tab: 'browse', location })
const VITALS = 'IDCR - Vital Signs Encounter.v1'
const EHR = '4577571e-52e0-4f20-b6db-b23bc9f6054a'
const UID = 'f1836050-d4d9-4431-9215-855b67b2c372::local.ehrbase.org::1'

describe('toHash and parseHash', () => {
  // Each route, the hash it produces, and back.
  const cases: [Route, string][] = [
    [browse({ view: 'overview' }), '#/'],
    [browse({ view: 'templates' }), '#/templates'],
    [browse({ view: 'patients' }), '#/patients'],
    [browse({ view: 'patients', page: 3 }), '#/patients?page=3'],
    [
      browse({ view: 'patients', templateId: VITALS, page: 2 }),
      '#/templates/IDCR%20-%20Vital%20Signs%20Encounter.v1/patients?page=2',
    ],
    [
      browse({ view: 'fields', templateId: VITALS, fields: ['vital_signs/blood_pressure/systolic', 'context/start_time'] }),
      '#/templates/IDCR%20-%20Vital%20Signs%20Encounter.v1/fields?f=vital_signs/blood_pressure/systolic&f=context/start_time',
    ],
    [browse({ view: 'fields', templateId: 'T', fields: [] }), '#/templates/T/fields'],
    [browse({ view: 'patient', ehrId: EHR }), `#/ehrs/${EHR}`],
    [
      browse({ view: 'patient', ehrId: EHR, templateId: VITALS, page: 2 }),
      `#/ehrs/${EHR}?template=IDCR%20-%20Vital%20Signs%20Encounter.v1&page=2`,
    ],
    // ':' stays readable in composition uids.
    [browse({ view: 'composition', ehrId: EHR, uid: UID }), `#/ehrs/${EHR}/compositions/${UID}`],
    [{ tab: 'aql' }, '#/aql'],
    [{ tab: 'aql', query: 'SELECT e FROM EHR e' }, '#/aql?q=SELECT%20e%20FROM%20EHR%20e'],
  ]

  it.each(cases)('%j ↔ %s', (route, hash) => {
    expect(toHash(route)).toBe(hash)
    expect(parseHash(hash)).toEqual(route)
  })

  it('leaves page 1 out of the URL', () => {
    expect(toHash(browse({ view: 'patients', page: 1 }))).toBe('#/patients')
    expect(toHash(browse({ view: 'patient', ehrId: EHR, page: 1 }))).toBe(`#/ehrs/${EHR}`)
  })

  // Characters that mean something in a hash, a path or a query string.
  it.each([
    'a/b',
    'with?question',
    'with#hash',
    'with&amp=x',
    'plus+sign',
    '100% sure',
    "O'Brien",
    'åäö ✓',
    'line\nbreak',
  ])('round-trips %j as a template id and a query', (text) => {
    const fields = browse({ view: 'fields', templateId: text, fields: [text] })
    expect(parseHash(toHash(fields))).toEqual(fields)
    const aql: Route = { tab: 'aql', query: text }
    expect(parseHash(toHash(aql))).toEqual(aql)
  })
})

describe('parseHash', () => {
  it.each(['', '#', '#/', '#/nowhere', '#/templates/T', '#/ehrs/x/compositions', '#/aql/extra'])(
    'falls back to the overview for %j',
    (hash) => {
      expect(parseHash(hash)).toEqual(browse({ view: 'overview' }))
    },
  )

  it('accepts a hash without the leading slash', () => {
    expect(parseHash('#templates')).toEqual(browse({ view: 'templates' }))
  })

  it('falls back to the overview on a malformed escape', () => {
    expect(parseHash('#/ehrs/%E0%A4%A')).toEqual(browse({ view: 'overview' }))
  })

  it.each(['0', '1', '-2', '1.5', 'abc', ''])('ignores page=%j', (page) => {
    expect(parseHash(`#/patients?page=${page}`)).toEqual(browse({ view: 'patients' }))
  })

  it('ignores empty path segments', () => {
    expect(parseHash('#//ehrs//abc/')).toEqual(browse({ view: 'patient', ehrId: 'abc' }))
  })
})
