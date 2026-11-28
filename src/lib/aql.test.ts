import { describe, expect, it } from 'vitest'
import { compositionsQuery } from './aql'

describe('compositionsQuery', () => {
  it('lists the latest compositions of a template', () => {
    expect(compositionsQuery('IDCR - Problem List.v1')).toBe(`SELECT e/ehr_id/value, c/uid/value, c/context/start_time/value
FROM EHR e CONTAINS COMPOSITION c
WHERE c/archetype_details/template_id/value = 'IDCR - Problem List.v1'
ORDER BY c/context/start_time/value DESC
LIMIT 50`)
  })

  it('escapes the template id', () => {
    expect(compositionsQuery("a'b\\c")).toContain("template_id/value = 'a\\'b\\\\c'")
  })
})
