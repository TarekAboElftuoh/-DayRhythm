/**
 * Head-to-head of candidate GGUF models on `src/ai/local/llmDevSet.json`. Driven by `ai-bench-models.yml`.
 * Usage: node scripts/ai-gate/bench_models.mjs [all|jais09|jais37|qwen35_4b] [--dry-run]
 * Env: LLAMA_SERVER (binary path), BENCH_OUT (result directory).
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, createReadStream, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { writeReport } from './bench_report.mjs';

const jais = (size, rev, sha) => ({
  repo: `IFM/Jais-3-${size}-GGUF`, rev, file: `Jais-3-${size}-Q4_K_M.gguf`, sha,
  kwargs: { reasoning_effort: 'low' }, tail: '<ifm|think_faster>',
});
const MODELS = {
  jais09: jais('0.9B', 'f8a89a2434489e7de33ef3d21e2d0949424f396d', 'e56a4b769c397a1fd2620cf1eec94513debb1664092d0dfad4af01083c2ac3b0'),
  jais37: jais('3.7B', '36c8c13837060e79094f4ffcc768a5444ba5110f', 'd2039e169049f0646f79bc27aec82ffc0842ff9af1bf75bfc16628929636e09a'),
  qwen35_4b: {
    repo: 'unsloth/Qwen3.5-4B-GGUF', rev: 'e87f176479d0855a907a41277aca2f8ee7a09523', file: 'Qwen3.5-4B-Q4_K_M.gguf',
    sha: '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
    kwargs: { enable_thinking: false }, tail: '</think>',
  },
};
const BASE = 'http://127.0.0.1:8080';
const MAX_TOKENS = 768; // one cap for all models; Jais "low" still writes a short thought
const VARIANTS = ['described', 'no_none'];
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.env.BENCH_OUT ?? join(tmpdir(), 'ai-bench');
const rows = JSON.parse(readFileSync(join(root, 'src/ai/local/llmDevSet.json'), 'utf8'));
const jsonl = join(out, 'results.jsonl');
const log = (record) => appendFileSync(jsonl, `${JSON.stringify(record)}\n`);

// Fixture and prompt variants mirror `src/ai/local/llmGate.test.ts`, which does not export them.
const context = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  events: [{ id: 'ev1', summary: 'اجتماع الشغل', start: '2026-12-23T11:00:00' }],
  tasks: [{ id: 't1', title: 'دفع فاتورة النت' }],
  medications: [{ id: 'm1', name: 'كونكور', time24: '09:00' }, { id: 'm2', name: 'فيتامين د', time24: '21:00' }],
  habits: [{ id: 'h1', title: 'قراءة' }, { id: 'h2', title: 'مشي' }], creative: [{ id: 'c1', name: 'رسم' }],
};

async function loadApp() {
  const vite = await createServer({
    configFile: false, root, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, watch: null, ws: false, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const load = (name) => vite.ssrLoadModule(`/src/ai/${name}.ts`);
  const app = {};
  for (const name of ['registry', 'local/localExamples', 'local/localPrompt', 'local/localProvider', 'local/toolJsonSchema']) {
    Object.assign(app, await load(name));
  }
  await vite.close();
  return app;
}

function buildSpec(app, variant, row) {
  const describeTool = (tool) => {
    const action = app.getAction(tool);
    if (!action) return tool;
    const meaning = action.description.split(/[.!\n]/)[0]?.trim().slice(0, 90) ?? tool;
    const props = app.toJsonSchema(action.schema).properties ?? {};
    const listKey = Object.keys(props).find((k) => props[k]?.type === 'array');
    if (listKey && props[listKey]?.items?.properties) {
      const item = props[listKey].items;
      const ops = Array.isArray(item.properties?.operation?.enum) ? item.properties.operation.enum.join('|') : '';
      const req = (item.required ?? []).join(',');
      const keys = Object.keys(item.properties ?? {}).filter((k) => k !== 'operation').slice(0, 6).join(',');
      return `- ${tool}: ${meaning}. args: {summaryAr, ${listKey}: [{operation(${ops}), ${keys}}]}` + (req ? ` (req: ${req})` : '');
    }
    const args = Object.entries(props).map(([k, v]) => (Array.isArray(v.enum) ? `${k}(${v.enum.join('|')})` : k)).join(', ');
    return `- ${tool}: ${meaning}. args: {${args}}`;
  };
  const ctx = { ...context, activeAlertKey: row.activeAlert ? 'alarm_2026-12-22_14:10' : undefined };
  const base = app.buildLocalSchema(row.tools);
  const messages = app.buildLocalMessages(row.text, row.tools, ctx, app.examplesFor(row.tools));
  const allowNone = variant !== 'no_none';
  const system = [
    'You turn one Egyptian Arabic request into one JSON tool call.',
    ...row.tools.map(describeTool),
    allowNone
      ? 'Call the matching tool whenever the user asks for one of the actions above. Use {"tool":"none"} ONLY for unrelated questions, negations, or out-of-scope requests.'
      : 'Pick the best matching tool from the list above and fill its JSON arguments.',
    ...messages[0].content.split('\n').slice(3),
  ].join('\n');
  const schema = allowNone ? base : { oneOf: (base.oneOf ?? []).filter((o) => o.properties?.tool?.const !== 'none') };
  return { messages: [{ role: 'system', content: system }, ...messages.slice(1)], schema };
}

/** `thinking` fills `reasoning_content` on few-shot replies: the Jais template rejects assistant turns without one. */
const withThinking = (messages, thinking) => messages.map(
  (m) => (thinking !== null && m.role === 'assistant' ? { ...m, reasoning_content: thinking } : m));

async function post(path, body) {
  const started = performance.now();
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    return { ok: res.ok, http: res.status, data: res.ok ? JSON.parse(text) : undefined, body: text, ms: performance.now() - started };
  } catch (error) {
    return { ok: false, http: 0, body: String(error?.cause ?? error), ms: performance.now() - started };
  }
}

const chat = (model, spec, thinking) => post('/v1/chat/completions', {
  messages: withThinking(spec.messages, thinking), max_tokens: MAX_TOKENS, temperature: 0, cache_prompt: false,
  chat_template_kwargs: model.kwargs,
  response_format: { type: 'json_schema', json_schema: { name: 'call', schema: spec.schema } },
});

/** Proves the model loads, few-shot history renders and the thinking flag reached the template. */
async function preflight(app, key, model) {
  const spec = buildSpec(app, 'described', rows[0]);
  for (const thinking of [null, '', '-']) {
    const rendered = await post('/apply-template', { messages: withThinking(spec.messages, thinking), chat_template_kwargs: model.kwargs });
    const prompt = rendered.data?.prompt ?? '';
    const flagOk = prompt.trimEnd().endsWith(model.tail);
    const reply = flagOk ? await chat(model, spec, thinking) : undefined;
    log({ model: key, preflight: true, thinking, http: rendered.http, flagOk, promptTail: prompt.slice(-200),
      error: rendered.ok ? undefined : rendered.body, chatHttp: reply?.http, chat: reply?.body });
    console.info(`[${key}] preflight thinking=${JSON.stringify(thinking)} template=${rendered.http} flag=${flagOk} chat=${reply?.http}`);
    if (reply?.ok) return thinking;
    console.info((reply?.body ?? (rendered.ok ? prompt.slice(-200) : rendered.body)).slice(0, 1500));
  }
  throw new Error('preflight failed: see the raw errors above and in results.jsonl');
}

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function startServer(gguf, logFile) {
  const bin = process.env.LLAMA_SERVER;
  const fd = openSync(logFile, 'w');
  const child = spawn(bin, ['-m', gguf, '-c', '4096', '-np', '1', '--jinja', '--host', '127.0.0.1', '--port', '8080'],
    { stdio: ['ignore', fd, fd], env: { ...process.env, LD_LIBRARY_PATH: dirname(bin) } });
  closeSync(fd);
  let dead = false;
  const exited = new Promise((resolve) => {
    const done = () => { dead = true; resolve(); };
    child.once('exit', done);
    child.once('error', done);
  });
  const stop = async () => { if (!dead) child.kill('SIGKILL'); await exited; };
  for (let i = 0; i < 150 && !dead; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return stop; } catch { /* not listening yet */ }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  await stop();
  console.info(readFileSync(logFile, 'utf8').slice(-4000));
  throw new Error('llama-server did not become healthy');
}

async function scoreRow(app, key, model, variant, row, thinking) {
  const spec = buildSpec(app, variant, row);
  const reply = await chat(model, spec, thinking);
  const choice = reply.data?.choices?.[0];
  const raw = choice?.message?.content ?? '';
  let status = choice ? 'invalid' : 'error';
  try { if (choice && app.matchesSchema(JSON.parse(raw), spec.schema)) status = 'ok'; } catch { /* invalid json */ }
  const picked = status === 'ok' ? app.parseLocalReply(raw, spec.schema).parts[0]?.functionCall?.name ?? 'none' : status;
  const record = {
    model: key, variant, id: row.id, expected: row.expected, tools: row.tools, picked, status, raw,
    reasoning: choice?.message?.reasoning_content, finish: choice?.finish_reason, http: reply.http,
    error: reply.ok ? undefined : reply.body, ms: Math.round(reply.ms),
    genTps: reply.data?.timings?.predicted_per_second, promptTps: reply.data?.timings?.prompt_per_second,
    tokens: reply.data?.usage?.completion_tokens,
  };
  log(record);
  console.info(`[${key}] ${variant} ${row.id} ${row.expected} -> ${picked} ${record.ms}ms`);
  return record;
}

async function benchModel(app, key, results) {
  const model = MODELS[key];
  const gguf = join(out, model.file);
  const result = (results[key] = { records: [] });
  let stop;
  try {
    const url = `https://huggingface.co/${model.repo}/resolve/${model.rev}/${model.file}`;
    const curl = spawnSync('curl', ['-fL', '--retry', '3', '-sS', '-o', gguf, url], { stdio: 'inherit' });
    if (curl.status !== 0) throw new Error(`download failed (curl ${curl.status})`);
    if ((await sha256(gguf)) !== model.sha) throw new Error('sha256 mismatch');
    stop = await startServer(gguf, join(out, `server-${key}.log`));
    const thinking = await preflight(app, key, model);
    for (const variant of VARIANTS) {
      for (const row of rows) {
        if (variant === 'no_none' && row.expected === 'none') continue;
        result.records.push(await scoreRow(app, key, model, variant, row, thinking));
        writeReport(results, out);
      }
    }
    const errors = result.records.filter((r) => r.status === 'error').length;
    if (errors) result.failure = `${errors} requests returned no reply`;
  } catch (error) {
    result.failure = String(error?.message ?? error);
  } finally {
    await stop?.();
    rmSync(gguf, { force: true });
    writeReport(results, out);
  }
}

const args = process.argv.slice(2);
const set = args.find((a) => !a.startsWith('--')) ?? 'all';
const keys = set === 'all' ? Object.keys(MODELS) : [set];
if (!keys.every((key) => Object.hasOwn(MODELS, key))) throw new Error(`unknown model_set: ${set}`);
const app = await loadApp();
if (args.includes('--dry-run')) {
  const specs = VARIANTS.flatMap((variant) => rows.map((row) => buildSpec(app, variant, row)));
  const shots = specs[0].messages.filter((m) => m.role === 'assistant').length;
  console.info(`dry run: ${rows.length} rows, ${specs.length} specs, ${shots} examples in the first, models ${keys.join(' ')}`);
} else {
  if (!process.env.LLAMA_SERVER) throw new Error('LLAMA_SERVER is not set');
  mkdirSync(out, { recursive: true });
  writeFileSync(jsonl, '');
  const results = {};
  for (const key of keys) await benchModel(app, key, results);
  console.info(readFileSync(join(out, 'summary.md'), 'utf8'));
  if (Object.values(results).some((r) => r.failure)) process.exitCode = 1;
}
