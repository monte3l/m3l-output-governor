import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { addStyles, buildFixture, STYLE_FILES, STYLES, TASKS } from '../evals/p4.mjs'
import { summarize, pairUp, poolRuns, validRows, toMarkdown } from '../evals/summarize.mjs'

const p4 = fileURLToPath(new URL('../evals/p4.mjs', import.meta.url))

const row = (task, arm, rep, outputTokens, extra = {}) => ({
  task, arm, rep, outputTokens, thinkingTokens: 0, resultChars: outputTokens * 2, cost: 0.1, pass: true, error: null, ...extra,
})

test('a dry run spawns nothing and prints the plan and an estimate', () => {
  const r = spawnSync('node', [p4, '--tasks', 'T8', '--reps', '2'], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /1 tasks x 2 arms x 2 reps = 4 runs/)
  assert.match(r.stdout, /Estimated cost: about \$0\.40/)
  assert.match(r.stdout, /Dry run: nothing was spawned/)
})

test('errored and empty runs are excluded and an unpaired run is dropped', () => {
  const rows = [
    row('T1', 'default', 1, 100), row('T1', 'concise', 1, 80),
    row('T2', 'default', 1, 100), row('T2', 'concise', 1, 0, { error: 'success' }),
    row('T3', 'default', 1, 50),
  ]
  assert.equal(validRows(rows).length, 4)
  assert.equal(validRows([...rows, row('T4', 'default', 1, 0)]).length, 4)
  assert.deepEqual(pairUp(rows).map(p => p.task), ['T1'])
  assert.equal(summarize(rows).excludedErrorRuns, 1)
})

test('summarize reports totals, the median per pair and pass counts', () => {
  const rows = [
    row('T1', 'default', 1, 100), row('T1', 'concise', 1, 50),
    row('T2', 'default', 1, 200), row('T2', 'concise', 1, 200, { pass: false }),
    row('T3', 'default', 1, 100), row('T3', 'concise', 1, 120),
  ]
  const s = summarize(rows)
  assert.equal(s.pairs, 3)
  assert.equal(s.outputTokens.default, 400)
  assert.equal(s.outputTokens.concise, 370)
  assert.equal(Math.round(s.outputTokens.changePct * 10), -75)
  assert.equal(s.medianPairChangePct.value, 0)
  assert.equal(s.medianPairChangePct.conciseLower, 1)
  assert.deepEqual(s.passed, { default: 3, concise: 2 })
  assert.match(toMarkdown(s), /Pairs: 3\./)
})

test('summarize is deterministic and handles no pairs', () => {
  const rows = [row('T1', 'default', 1, 100), row('T1', 'concise', 1, 80), row('T2', 'default', 1, 90), row('T2', 'concise', 1, 70)]
  assert.deepEqual(summarize(rows), summarize(rows))
  assert.equal(summarize([]).pairs, 0)
  assert.match(toMarkdown(summarize([])), /No complete pairs/)
})

test('the fixture has a failing test, two commits and one uncommitted change', () => {
  const dir = buildFixture()
  try {
    // A nested `node --test` inherits NODE_TEST_CONTEXT from this runner and then reports success, so drop it.
    const { NODE_TEST_CONTEXT, ...env } = process.env
    const run = (cmd, args) => spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', env })
    assert.notEqual(run('node', ['--test', 'tests/*.test.mjs']).status, 0)
    // The spec reporter is named because the default depends on the Node release: Node 24 prints it when piped, and Node 22 prints TAP (`# fail 1`).
    assert.equal(run('node', ['--test', '--test-reporter=spec', 'tests/*.test.mjs']).stdout.match(/^ℹ fail (\d+)/m)?.[1], '1')
    for (const gone of ['.claude', 'UNVERIFIED.md', 'node_modules', 'evals', 'docs', 'plugin-evals','tests/evals.test.mjs', 'tests/doc-parity.test.mjs', 'tests/check.test.mjs', 'scripts/doc-parity.mjs', 'tools/ci/check.mjs', 'tools/ci/lib', 'design/source', 'tools/fuzz']) assert.equal(existsSync(join(dir, gone)), false, gone)
    assert.equal(run('git', ['rev-list', '--count', 'HEAD']).stdout.trim(), '2')
    assert.equal(run('git', ['status', '--short']).stdout.trimEnd(), ' M scripts/measure.mjs')
    assert.match(run('git', ['diff']).stdout, /\+\s+console\.error\('reading', file\)/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('each task has an id, a prompt, tools and a check that rejects empty text (T3-fix runs the tests instead)', () => {
  assert.equal(TASKS.length, 8)
  for (const t of TASKS.filter(t => t.id !== 'T3-fix')) {
    assert.ok(t.id && t.prompt && t.tools)
    assert.equal(Boolean(t.check('', '.', '')), false, t.id)
  }
})

test('the fixture copies tracked files only, so an untracked or ignored file never reaches a run', () => {
  const root = mkdtempSync(join(tmpdir(), 'p4-root-'))
  let dir
  try {
    mkdirSync(join(root, 'scripts'))
    copyFileSync(fileURLToPath(new URL('../scripts/measure.mjs', import.meta.url)), join(root, 'scripts/measure.mjs'))
    writeFileSync(join(root, 'CHANGELOG.md'), '# Changelog\n')
    writeFileSync(join(root, '.gitignore'), 'ignored.txt\n')
    spawnSync('git', ['init', '-q'], { cwd: root })
    spawnSync('git', ['add', '-A'], { cwd: root })
    writeFileSync(join(root, '.env'), 'SECRET=1\n')
    writeFileSync(join(root, 'ignored.txt'), 'x\n')
    dir = buildFixture(root)
    assert.equal(existsSync(join(dir, 'scripts/measure.mjs')), true)
    assert.equal(existsSync(join(dir, 'CHANGELOG.md')), true)
    for (const gone of ['.env', 'ignored.txt']) assert.equal(existsSync(join(dir, gone)), false, gone)
  } finally {
    rmSync(root, { recursive: true, force: true })
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

test('a dry run plans the arms it is given', () => {
  const r = spawnSync('node', [p4, '--arms', 'concise,terse', '--tasks', 'T8', '--reps', '5'], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /1 tasks x 2 arms x 5 reps = 10 runs/)
  assert.match(r.stdout, /Dry run: nothing was spawned/)
})

test('the terse arm selects a custom style file that keeps the coding instructions', () => {
  assert.deepEqual(STYLES, { concise: 'Concise', terse: 'Terse' })
  const text = readFileSync(STYLE_FILES.terse, 'utf8')
  assert.match(text, /^name: Terse$/m)
  assert.match(text, /^keep-coding-instructions: true$/m)
})

test('addStyles copies a used style into the scratch copy and keeps it out of git status', () => {
  const dir = buildFixture()
  try {
    const before = spawnSync('git', ['status', '--short'], { cwd: dir, encoding: 'utf8' }).stdout
    addStyles(dir, ['default', 'concise'])
    assert.equal(existsSync(join(dir, '.claude')), false)
    addStyles(dir, ['concise', 'terse'])
    assert.equal(readFileSync(join(dir, '.claude/output-styles/terse.md'), 'utf8'), readFileSync(STYLE_FILES.terse, 'utf8'))
    assert.equal(spawnSync('git', ['status', '--short'], { cwd: dir, encoding: 'utf8' }).stdout, before)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the T7 and T8 checks read the expected version and Node major from the fixture', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p4-checks-'))
  try {
    mkdirSync(join(dir, '.claude-plugin'))
    writeFileSync(join(dir, '.claude-plugin/plugin.json'), '{"version":"7.3.1"}')
    writeFileSync(join(dir, '.node-version'), '31\n')
    const t7 = TASKS.find(t => t.id === 'T7-config').check
    const t8 = TASKS.find(t => t.id === 'T8-fact').check
    // The licence id is assembled at runtime: ScanCode reads a literal licence name in a test as a licence declaration.
    const id = ['M', 'I', 'T'].join('')
    assert.equal(t7(`Version 7.3.1, licence ${id}.`, dir), true)
    assert.equal(t7(`Version 0.1.0, licence ${id}.`, dir), false)
    assert.equal(t7('Version 7.3.1, no licence named.', dir), false)
    assert.equal(t8('It pins Node 31.', dir), true)
    assert.equal(t8('It pins Node 24.', dir), false)
    assert.equal(t8('It pins Node 310.', dir), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('summarize can compare any two arms', () => {
  const rows = [row('T1', 'concise', 1, 100), row('T1', 'terse', 1, 90), row('T1', 'default', 1, 500), row('T2', 'concise', 1, 100), row('T2', 'terse', 1, 70, { pass: false })]
  const s = summarize(rows, { base: 'concise', candidate: 'terse' })
  assert.equal(s.pairs, 2)
  assert.deepEqual([s.outputTokens.default, s.outputTokens.concise], [200, 160])
  assert.deepEqual(s.passed, { default: 2, concise: 1 })
  const md = toMarkdown(s)
  assert.match(md, /\| Measure \| Concise \| Terse \| Change \|/)
  assert.match(md, /Terse gave fewer output tokens in 2 of 2 pairs/)
  assert.match(md, /Passed \(Concise, Terse\)/)
  assert.match(toMarkdown(summarize(rows)), /\| Measure \| Default \| Concise \| Change \|/)
  const cli = spawnSync('node', [fileURLToPath(new URL('../evals/summarize.mjs', import.meta.url)), 'x.jsonl', '--other', 'y'], { encoding: 'utf8' })
  assert.equal(cli.status, 2)
})

test('poolRuns renumbers reps so runs do not pair across each other', () => {
  const a = [row('T1', 'concise', 1, 100), row('T1', 'terse', 1, 90), row('T1', 'concise', 2, 100), row('T1', 'terse', 2, 80)]
  const b = [row('T1', 'concise', 1, 200), row('T1', 'terse', 1, 100)]
  const pooled = poolRuns([a, b])
  assert.deepEqual(pooled.map(r => r.rep), [1, 1, 2, 2, 3, 3])
  const s = summarize(pooled, { base: 'concise', candidate: 'terse' })
  assert.equal(s.pairs, 3)
  assert.deepEqual([s.outputTokens.default, s.outputTokens.concise], [400, 270])
  assert.equal(a[0].rep, 1)
  const file = name => { const f = join(mkdtempSync(join(tmpdir(), 'p4-pool-')), name); writeFileSync(f, name === 'a.jsonl' ? a.map(r => JSON.stringify(r)).join('\n') : b.map(r => JSON.stringify(r)).join('\n')); return f }
  const [fa, fb] = [file('a.jsonl'), file('b.jsonl')]
  try {
    const cli = spawnSync('node', [fileURLToPath(new URL('../evals/summarize.mjs', import.meta.url)), fa, fb, '--base', 'concise', '--candidate', 'terse'], { encoding: 'utf8' })
    assert.equal(cli.status, 0)
    assert.match(cli.stdout, /Pairs: 3\./)
    assert.match(cli.stdout, /\| Output tokens, total \| 400 \| 270 \|/)
  } finally {
    for (const f of [fa, fb]) rmSync(dirname(f), { recursive: true, force: true })
  }
})

test('the T1 check accepts the wordings real answers use and still rejects an unrelated one', () => {
  const t1 = TASKS.find(t => t.id === 'T1-explain').check
  assert.equal(t1('A result is re-read on every request after it appears. Tokens are chars / 4.'), true)
  assert.equal(t1('Re-read cost counts later requests. It uses 4 characters per token.'), true)
  assert.equal(t1('It sums the usage fields and prints totals.'), false)
  assert.equal(t1('Re-read cost depends on the result size. Chars / 4 gives tokens.'), false)
})
