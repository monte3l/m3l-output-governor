// Property-based fuzz tests for scripts/measure.mjs, run by the `fuzz` lane of verify.yml.
// The file is `.js`, not `.mjs`, because OpenSSF Scorecard's Fuzzing check only scans `*.js` for a fast-check import.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import * as fc from 'fast-check'

import { measure } from '../../scripts/measure.mjs'

const dir = mkdtempSync(join(tmpdir(), 'm3l-og-fuzz-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))

let n = 0
const write = lines => {
  const file = join(dir, `s${n++}.jsonl`)
  writeFileSync(file, lines.join('\n'))
  return file
}

const TOOLS = ['Bash', 'Read', 'Grep', 'Edit']
const MARKER = 'FUZZ-PRIVATE-'

// Any JSON value where a transcript field is expected, so malformed transcripts are covered too.
const anything = fc.jsonValue({ maxDepth: 3 })
const block = fc.oneof(
  anything,
  fc.record({ type: fc.constantFrom('text', 'tool_use', 'tool_result', 'thinking'), id: fc.oneof(fc.constantFrom('t0', 't1'), anything), name: fc.oneof(fc.constantFrom(...TOOLS, '__proto__', 'constructor', 'toString'), anything), tool_use_id: fc.oneof(fc.constantFrom('t0', 't1'), anything), text: anything, content: anything }, { requiredKeys: ['type'] }),
)
const message = fc.record({ id: anything, usage: fc.oneof(anything, fc.dictionary(fc.constantFrom('input_tokens', 'output_tokens', 'cache_read_input_tokens', 'iterations', 'output_tokens_details'), anything)), content: fc.oneof(anything, fc.array(block, { maxLength: 4 })) }, { requiredKeys: [] })
const row = fc.oneof(
  anything,
  fc.record({ type: fc.constantFrom('assistant', 'user', 'system', 'summary'), uuid: anything, message: fc.oneof(anything, message) }, { requiredKeys: ['type'] }),
)
const line = fc.oneof(row.map(r => JSON.stringify(r)), fc.string({ maxLength: 40 }))

const NUMBER_FIELDS = r => [
  r.sessions, r.subagentFiles, r.requests, r.multiIterationRequests,
  ...Object.values(r.exact),
  r.estimated.bashResults, r.estimated.bashMaxChars, r.estimated.bashOverGate, r.estimated.bashOverGateTokens,
  ...Object.values(r.estimated.rereadTokens), r.estimated.bashOverGateShareOfBilledInput,
  ...Object.values(r.estimated.toolResultTokensByTool),
]
const assertCounts = r => {
  for (const v of NUMBER_FIELDS(r)) assert.ok(typeof v === 'number' && Number.isFinite(v) && v >= 0, `not a count: ${v}`)
}

test('any transcript, however malformed, is read as one session of finite counts', async () => {
  await fc.assert(fc.property(fc.array(line, { maxLength: 12 }), lines => {
    const r = measure([write(lines)])
    assert.equal(r.sessions, 1)
    assertCounts(r)
  }), { numRuns: 500 })
})

// Well-formed transcripts: a request with usage and tool calls, then the results of those calls.
const usage = fc.record({
  input_tokens: fc.nat(10_000),
  cache_read_input_tokens: fc.nat(100_000),
  cache_creation_input_tokens: fc.nat(10_000),
  output_tokens: fc.nat(5_000),
}).chain(u => fc.nat(u.output_tokens).map(thinking => ({ ...u, output_tokens_details: { thinking_tokens: thinking } })))
const turn = fc.record({
  usage,
  calls: fc.array(fc.record({ tool: fc.constantFrom(...TOOLS), chars: fc.nat(20_000), secret: fc.string({ minLength: 1, maxLength: 12 }) }), { maxLength: 3 }),
  duplicated: fc.boolean(),
})

const transcript = turns => {
  const lines = []
  turns.forEach((t, i) => {
    const content = [{ type: 'text', text: `${MARKER}text-${i}` }, ...t.calls.map((c, j) => ({ type: 'tool_use', id: `t${i}-${j}`, name: c.tool }))]
    const a = JSON.stringify({ type: 'assistant', uuid: `u${i}`, message: { id: `m${i}`, usage: t.usage, content } })
    lines.push(a)
    // Claude Code writes one line per content block, all carrying the same message id and usage.
    if (t.duplicated) lines.push(a)
    for (const [j, c] of t.calls.entries()) {
      const text = (MARKER + c.secret).padEnd(c.chars, 'x')
      lines.push(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `t${i}-${j}`, content: text }] } }))
    }
  })
  return lines
}

test('exact totals equal the sum of usage over distinct message ids', async () => {
  await fc.assert(fc.property(fc.array(turn, { maxLength: 8 }), turns => {
    const r = measure([write(transcript(turns))])
    const total = key => turns.reduce((s, t) => s + t.usage[key], 0)
    assert.equal(r.requests, turns.length)
    assert.equal(r.exact.input, total('input_tokens'))
    assert.equal(r.exact.cacheRead, total('cache_read_input_tokens'))
    assert.equal(r.exact.output, total('output_tokens'))
    assert.equal(r.exact.thinking, turns.reduce((s, t) => s + t.usage.output_tokens_details.thinking_tokens, 0))
    assert.ok(r.exact.thinkingShareOfOutput >= 0 && r.exact.thinkingShareOfOutput <= 1)
    assertCounts(r)
  }))
})

test('the report holds counts and tool names only, never transcript text', async () => {
  await fc.assert(fc.property(fc.array(turn, { minLength: 1, maxLength: 6 }), turns => {
    const r = measure([write(transcript(turns))])
    assert.ok(!JSON.stringify(r).includes(MARKER), 'transcript text reached the report')
    for (const k of Object.keys(r.estimated.toolResultTokensByTool)) assert.ok(TOOLS.includes(k), `unexpected key ${k}`)
  }))
})

test('the gate counts exactly the Bash results at or over it, and never more for a higher gate', async () => {
  await fc.assert(fc.property(fc.array(turn, { maxLength: 8 }), fc.integer({ min: 1, max: 20_000 }), fc.integer({ min: 1, max: 20_000 }), (turns, a, b) => {
    const [low, high] = a <= b ? [a, b] : [b, a]
    const file = write(transcript(turns))
    const bash = turns.flatMap(t => t.calls).filter(c => c.tool === 'Bash').map(c => Math.max(c.chars, MARKER.length + c.secret.length))
    const atLow = measure([file], { gateChars: low }).estimated
    const atHigh = measure([file], { gateChars: high }).estimated
    assert.equal(atLow.bashResults, bash.length)
    assert.equal(atLow.bashOverGate, bash.filter(c => c >= low).length)
    assert.equal(atHigh.bashOverGate, bash.filter(c => c >= high).length)
    assert.ok(atHigh.bashOverGate <= atLow.bashOverGate)
    assert.ok(atHigh.bashOverGateShareOfBilledInput <= atLow.bashOverGateShareOfBilledInput)
  }))
})
