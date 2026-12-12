// Summarises P4 result rows (one JSON object per line) into counts and a seeded bootstrap interval.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const BOOTSTRAP_RESAMPLES = 5000
const BOOTSTRAP_SEED = 12345

const median = values => {
  const a = [...values].sort((x, y) => x - y)
  const n = a.length
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2
}
const sum = (rows, key) => rows.reduce((total, r) => total + (r[key] ?? 0), 0)
const change = (from, to) => (to / from - 1) * 100

/** Rows that finished: an errored run (for example a spend-limit 400) carries no tokens and is excluded. */
export const validRows = rows => rows.filter(r => !r.error && r.outputTokens > 0)

// The arms compared. The result keeps the keys `default` (the base arm) and `concise` (the candidate arm) whatever they are.
const ARMS = { base: 'default', candidate: 'concise' }

/** Pairs a base-arm row with a candidate-arm row of the same task and rep (default with concise unless told otherwise). */
// Defaults are per field, so `rows.map(summarize)`, which passes an index as the second argument, still pairs default with concise.
export const pairUp = (rows, { base = ARMS.base, candidate = ARMS.candidate } = {}) => {
  const byKey = new Map(validRows(rows).map(r => [`${r.task}|${r.rep}|${r.arm}`, r]))
  const pairs = []
  for (const r of byKey.values()) {
    if (r.arm !== base) continue
    const concise = byKey.get(`${r.task}|${r.rep}|${candidate}`)
    if (concise) pairs.push({ task: r.task, rep: r.rep, d: r, c: concise })
  }
  return pairs
}

const bootstrap = pairs => {
  let seed = BOOTSTRAP_SEED
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
  const totals = []
  const medians = []
  for (let b = 0; b < BOOTSTRAP_RESAMPLES; b++) {
    let d = 0
    let c = 0
    const changes = []
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[Math.floor(random() * pairs.length)]
      d += p.d.outputTokens
      c += p.c.outputTokens
      changes.push(change(p.d.outputTokens, p.c.outputTokens))
    }
    totals.push(change(d, c))
    medians.push(median(changes))
  }
  const interval = values => {
    const a = [...values].sort((x, y) => x - y)
    return [a[Math.floor(a.length * 0.025)], a[Math.floor(a.length * 0.975)]]
  }
  return { total: interval(totals), median: interval(medians) }
}

export const summarize = (rows, { base = ARMS.base, candidate = ARMS.candidate } = {}) => {
  const arms = { base, candidate }
  const pairs = pairUp(rows, arms)
  if (!pairs.length) return { pairs: 0, arms }
  const defaults = pairs.map(p => p.d)
  const concises = pairs.map(p => p.c)
  const perPair = pairs.map(p => change(p.d.outputTokens, p.c.outputTokens)).sort((a, b) => a - b)
  const tasks = [...new Set(pairs.map(p => p.task))].sort().map(task => {
    const group = pairs.filter(p => p.task === task)
    return {
      task,
      pairs: group.length,
      medianChangePct: median(group.map(p => change(p.d.outputTokens, p.c.outputTokens))),
      passDefault: group.filter(p => p.d.pass).length,
      passConcise: group.filter(p => p.c.pass).length,
    }
  })
  const totals = key => [sum(defaults, key), sum(concises, key)]
  const output = totals('outputTokens')
  const chars = totals('resultChars')
  const thinking = totals('thinkingTokens')
  const cost = totals('cost')
  const interval = bootstrap(pairs)
  return {
    pairs: pairs.length,
    arms,
    outputTokens: { default: output[0], concise: output[1], changePct: change(...output), intervalPct: interval.total },
    medianPairChangePct: { value: median(perPair), intervalPct: interval.median, conciseLower: perPair.filter(x => x < 0).length, min: perPair[0], max: perPair[perPair.length - 1] },
    visibleChars: { default: chars[0], concise: chars[1], changePct: change(...chars) },
    thinkingTokens: { default: thinking[0], concise: thinking[1], changePct: change(...thinking) },
    cost: { default: cost[0], concise: cost[1], changePct: change(...cost) },
    passed: { default: defaults.filter(r => r.pass).length, concise: concises.filter(r => r.pass).length },
    tasks,
    excludedErrorRuns: rows.length - validRows(rows).length,
  }
}

/** Joins the rows of several runs into one set. Reps are renumbered after the previous run's highest, so no two runs' pairs collide. */
export const poolRuns = runs => {
  let offset = 0
  return runs.flatMap(rows => {
    const shifted = rows.map(r => ({ ...r, rep: r.rep + offset }))
    offset += Math.max(0, ...rows.map(r => r.rep))
    return shifted
  })
}

const pct = n => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`

export const toMarkdown = s => {
  if (!s.pairs) return 'No complete pairs.\n'
  const [lo, hi] = s.outputTokens.intervalPct
  const [mlo, mhi] = s.medianPairChangePct.intervalPct
  const label = arm => arm[0].toUpperCase() + arm.slice(1)
  const B = label(s.arms.base)
  const C = label(s.arms.candidate)
  return [
    `Pairs: ${s.pairs}. Errored runs excluded: ${s.excludedErrorRuns}.`,
    '',
    `| Measure | ${B} | ${C} | Change |`,
    '| --- | --- | --- | --- |',
    `| Output tokens, total | ${s.outputTokens.default} | ${s.outputTokens.concise} | ${pct(s.outputTokens.changePct)} (95% interval ${pct(lo)} to ${pct(hi)}) |`,
    `| Output tokens, median per pair | | | ${pct(s.medianPairChangePct.value)} (95% interval ${pct(mlo)} to ${pct(mhi)}) |`,
    `| Visible answer characters | ${s.visibleChars.default} | ${s.visibleChars.concise} | ${pct(s.visibleChars.changePct)} |`,
    `| Thinking tokens | ${s.thinkingTokens.default} | ${s.thinkingTokens.concise} | ${pct(s.thinkingTokens.changePct)} |`,
    `| Cost (USD) | ${s.cost.default.toFixed(2)} | ${s.cost.concise.toFixed(2)} | ${pct(s.cost.changePct)} |`,
    `| Checks passed | ${s.passed.default}/${s.pairs} | ${s.passed.concise}/${s.pairs} | |`,
    '',
    `${C} gave fewer output tokens in ${s.medianPairChangePct.conciseLower} of ${s.pairs} pairs (range ${pct(s.medianPairChangePct.min)} to ${pct(s.medianPairChangePct.max)}).`,
    '',
    `| Task | Pairs | Median output change | Passed (${s.arms.base === 'default' ? 'default' : B}, ${C}) |`,
    '| --- | --- | --- | --- |',
    ...s.tasks.map(t => `| ${t.task} | ${t.pairs} | ${pct(t.medianChangePct)} | ${t.passDefault}/${t.pairs}, ${t.passConcise}/${t.pairs} |`),
    '',
  ].join('\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2)
  const cut = args.findIndex(a => a.startsWith('--'))
  const files = cut === -1 ? args : args.slice(0, cut)
  const rest = cut === -1 ? [] : args.slice(cut)
  const flag = name => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined }
  const arms = { base: flag('base') ?? ARMS.base, candidate: flag('candidate') ?? ARMS.candidate }
  if (!files.length || rest.some((a, i) => i % 2 === 0 && !['--base', '--candidate'].includes(a)) || rest.length % 2) {
    console.error('usage: summarize.mjs <results.jsonl>... [--base <arm>] [--candidate <arm>]')
    process.exit(2)
  }
  const runs = files.map(file => readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)))
  process.stdout.write(toMarkdown(summarize(poolRuns(runs), arms)))
}
