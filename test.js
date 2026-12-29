// Runs the Code steps and key expressions inside workflow.json on sample data with mocked API answers. Run: npm test
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { DateTime } = require('luxon');

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const load = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'workflow.json'), 'utf8'));
const $now = DateTime.fromISO('2026-12-23T12:00:00', { zone: 'Africa/Lagos' }); // 05:00 Wednesday in Chicago
const answer = (data, stop = 'end_turn') => ({ json: { type: 'message', stop_reason: stop, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(data) }] } });
const apiError = { json: { error: { message: 'overloaded' } } };

function checkWiring(wf) {
  const names = new Set(wf.nodes.map((n) => n.name));
  assert.equal(names.size, wf.nodes.length, wf.name + ': duplicate node names');
  for (const [from, c] of Object.entries(wf.connections)) {
    assert.ok(names.has(from), wf.name + ': unknown source ' + from);
    c.main.flat().forEach((t) => assert.ok(names.has(t.node), wf.name + ': unknown target ' + t.node));
  }
  wf.nodes.filter((n) => n.type.endsWith('.code')).forEach((n) => new AsyncFunction('$', '$input', '$json', '$now', n.parameters.jsCode));
  const ids = new Set(wf.nodes.map((n) => n.id));
  assert.equal(ids.size, wf.nodes.length, wf.name + ': duplicate node ids');
  wf.nodes.filter((n) => n.type.endsWith('.httpRequest') && n.parameters.authentication).forEach((n) => assert.ok(n.credentials, n.name + ' has no credential'));
}

async function run(wf, name, input, ctx, pairs = {}) {
  const n = wf.nodes.find((x) => x.name === name);
  assert.ok(n, 'no node ' + name);
  const fn = new AsyncFunction('$', '$input', '$json', '$now', n.parameters.jsCode);
  const self = { helpers: { getBinaryDataBuffer: async (i, key) => Buffer.from(input[i].binary[key].data, 'base64') } };
  const accessor = (i) => (node) => {
    const out = ctx[node];
    const pick = (k) => (pairs[node] ? pairs[node][k] : (out || [])[k]);
    return { all: () => out || [], first: () => (out || [])[0], isExecuted: !!out, item: pick(i), itemMatching: pick };
  };
  const $input = { all: () => input, first: () => input[0] };
  let out;
  if (n.parameters.mode === 'runOnceForEachItem') {
    out = [];
    for (let i = 0; i < input.length; i++) out.push(await fn.call(self, accessor(i), $input, input[i].json, $now));
  } else {
    out = await fn.call(self, accessor(0), $input, undefined, $now);
  }
  ctx[name] = out;
  return out;
}

function expr(wf, name, key, item, ctx, i = 0) {
  const n = wf.nodes.find((x) => x.name === name);
  const raw = key.split('.').reduce((o, k) => o[k], n.parameters);
  assert.ok(raw.startsWith('='), name + '.' + key + ' is not an expression');
  const $ = (node) => ({ first: () => ctx[node][0], all: () => ctx[node], item: ctx[node][i] });
  return raw.slice(1).replace(/\{\{([\s\S]+?)\}\}/g, (_, js) => {
    const v = new Function('$', '$json', '$now', 'return (' + js + ');')($, item.json, $now);
    return typeof v === 'string' ? v : JSON.stringify(v);
  });
}
const query = (wf, name, key) => wf.nodes.find((x) => x.name === name).parameters.queryParameters.parameters.find((p) => p.name === key).value;

let passed = 0;
const test = async (title, fn) => { await fn(); passed++; console.log('ok  ' + title); };

(async () => {
  const wf = load();
  checkWiring(wf);
  const ctx = {};
  const daysAgo = (d) => $now.minus({ days: d }).toUTC().toISO();
  const ytVideo = (id, views, d, duration = 'PT45S') => ({ id, snippet: { title: 'Short ' + id, description: 'caption ' + id, publishedAt: daysAgo(d) },
    statistics: { viewCount: String(views), likeCount: '100', commentCount: '10' }, contentDetails: { duration } });
  await test('outliers: YouTube, Instagram and TikTok are normalised and 3x videos are found', async () => {
    await run(wf, 'Settings', [], ctx);
    ctx['Reported videos'] = [{ json: { video_key: 'youtube:seen1' } }];
    ctx['YouTube creators'] = [{ json: { handle: '@coach_a' } }];
    const yt = [ytVideo('big1', 150000, 3), ytVideo('seen1', 160000, 4), ytVideo('long1', 900000, 5, 'PT12M3S')];
    for (let i = 0; i < 8; i++) yt.push(ytVideo('n' + i, 20000 + i * 500, 10 + i * 5));
    const norm = await run(wf, 'Normalize YouTube', [{ json: { items: yt } }], ctx);
    assert.equal(norm.length, 10, 'the 12 minute video is not a Short');
    ctx['Apify: Instagram Reels'] = [{ json: { shortCode: 'IGBIG', url: 'https://www.instagram.com/reel/IGBIG/', ownerUsername: 'coach_b', caption: 'Stop eating fruit like this',
      videoPlayCount: 240000, likesCount: 9000, commentsCount: 300, timestamp: daysAgo(2), videoDuration: 31, transcript: 'Here is the fruit rule' } }]
      .concat([0, 1, 2, 3, 4, 5].map((i) => ({ json: { shortCode: 'IG' + i, url: 'https://www.instagram.com/reel/IG' + i + '/', ownerUsername: 'coach_b', caption: 'reel ' + i,
        videoPlayCount: 30000 + i * 1000, timestamp: daysAgo(8 + i * 6) } })));
    ctx['Apify: TikTok videos'] = [{ json: { error: { message: 'actor failed' } } }];
    const out = (await run(wf, 'Find outliers', [], ctx))[0].json;
    assert.deepEqual(out.outliers.map((v) => v.video_key), ['instagram:IGBIG', 'youtube:big1']);
    assert.equal(out.outliers[1].baseline, 22250);
    assert.equal(out.outliers[1].score, 6.7);
    assert.match(out.request.messages[0].content[0].text, /usual: 22250, 6\.7x/);
    assert.match(expr(wf, 'Apify: Instagram Reels', 'jsonBody', { json: {} }, ctx), /"username":\["add_instagram_username"\]/);
  });
  await test('outliers: analysis becomes Airtable records, a daily report and reported rows', async () => {
    const f = ctx['Find outliers'][0].json;
    const idea = (k, topic) => ({ video_key: k, topic, why_it_worked: 'Contrarian hook against a common belief', hook_used: 'Stop eating fruit like this',
      format: 'myth_vs_fact', our_angle: 'Show the protein pairing on a real plate', suggested_hook: 'Fruit is not your problem. This is.', fit: 5,
      claims_to_check: ['Whole fruit raises blood sugar less than juice'] });
    const b = (await run(wf, 'Board and report', [answer({ ideas: [idea('instagram:IGBIG', 'Fruit myths'), idea('youtube:big1', 'Afternoon crash')] })], ctx))[0].json;
    assert.equal(b.batches.length, 1);
    assert.equal(b.batches[0].records[0].fields.Status, 'New');
    assert.equal(b.batches[0].records[0].fields['Outlier score'], f.outliers[0].score);
    assert.equal(b.batches[0].records[0].fields['Why it worked'], 'Contrarian hook against a common belief');
    assert.match(b.report.body, /Our angle: Show the protein pairing/);
    assert.equal(b.report.subject, 'Content outliers: 2 new ideas today');
    const batches = await run(wf, 'Airtable batches', [{ json: b }], ctx);
    assert.equal(expr(wf, 'Airtable: add ideas', 'url', batches[0], ctx), 'https://api.airtable.com/v0/add-airtable-base-id/Content%20board');
    const seen = await run(wf, 'Reported rows', [{ json: b }], ctx);
    assert.equal(seen[1].json.video_key, 'youtube:big1');
    assert.equal(typeof seen[1].json.views, 'number');
    const none = (await run(wf, 'Nothing new', [], ctx))[0].json;
    assert.equal(none.report.subject, 'Content outliers: nothing new today');
  });
  await test('outliers: approved ideas get scripts with claims to check; failures are flagged', async () => {
    const recs = { records: [{ id: 'rec1', fields: { Title: 'Fruit myths', Status: 'Approved', 'Our angle': 'Protein pairing', 'Suggested hook': 'Fruit is not your problem.' } }] };
    const reqs = await run(wf, 'Script requests', [{ json: recs }], ctx);
    assert.equal(reqs[0].json.record_id, 'rec1');
    assert.match(reqs[0].json.request.system, /never invent studies/);
    assert.equal(reqs[0].json.request.output_config.effort, 'high');
    const script = { hooks: ['Fruit is not your problem.', 'Your smoothie is.', 'Eat it, do not drink it.'],
      visual_hook: { opening_shot: 'Whole apple next to a juice glass', camera: 'Overhead, then eye level', props: 'apple, juice, Greek yogurt', movement: 'Slide the juice out of frame' },
      script: 'Whole fruit comes with fibre...', on_screen_text: ['Eat it whole', 'Add protein'], caption: 'The fruit rule I give every client', cta: 'Grab the free 7-day guide in my bio',
      claims_to_check: [{ claim: 'Fibre slows sugar absorption', source_to_find: 'Recent systematic review on dietary fibre and glycaemic response' }], filming_notes: 'Natural light, kitchen' };
    const ok = (await run(wf, 'Script fields', [answer(script)], ctx, { 'Script requests': reqs }))[0].json;
    assert.equal(ok.records[0].id, 'rec1');
    assert.equal(ok.records[0].fields.Status, 'Scripting');
    assert.match(ok.records[0].fields['Visual hook'], /Opening shot: Whole apple/);
    const bad = (await run(wf, 'Script fields', [apiError], ctx, { 'Script requests': reqs }))[0].json;
    assert.equal(bad.records[0].fields.Status, 'Needs attention');
    assert.equal(wf.nodes.find((n) => n.name === 'Airtable: save script').parameters.method, 'PATCH');
    assert.equal(query(wf, 'Airtable: approved ideas', 'filterByFormula'), "AND({Status} = 'Approved', {Script} = '')");
  });
  await test('outliers: daily Story plan uses no invented testimonials', async () => {
    const req = (await run(wf, 'Story plan request', [], ctx))[0].json.request;
    assert.match(req.system, /none available, so skip testimonial frames/);
    const plan = { theme: 'Myth vs fact: breakfast', frames: [{ pillar: 'education', type: 'poll', what_to_capture: 'Photo of two breakfasts', on_screen_text: 'Which keeps you full?', sticker: 'Poll: A / B' }] };
    const out = (await run(wf, 'Story plan', [answer(plan)], ctx))[0].json;
    assert.equal(out.airtable.records[0].fields.Frames, 1);
    assert.equal(out.email.subject, "Today's Stories: Myth vs fact: breakfast");
    const failed = (await run(wf, 'Story plan', [apiError], ctx))[0].json;
    assert.equal(failed.airtable, null);
  });

  await test('the workflow file is wired correctly, switched off and holds no saved credential', () => {
    const wf = require('./workflow.json');
    const names = new Set(wf.nodes.map((n) => n.name));
    assert.equal(names.size, wf.nodes.length, 'step names are unique');
    assert.equal(wf.active, false);
    for (const [from, outputs] of Object.entries(wf.connections)) {
      assert.ok(names.has(from), 'unknown step ' + from);
      for (const target of outputs.main.flat()) assert.ok(names.has(target.node), 'unknown step ' + target.node);
    }
    for (const n of wf.nodes) for (const c of Object.values(n.credentials || {})) assert.equal(c.id, null, n.name + ' carries a saved credential');
  });

  console.log('\n' + passed + ' tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
