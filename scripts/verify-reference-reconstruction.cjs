// Offline regression runner: no account writes, network requests, or database access.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  if (name.startsWith('@/')) name = path.join(root, name.slice(2));
  if (name === 'server-only') name = path.join(root, 'mcp/tests/server-only.cjs');
  return resolve.call(this, name, ...args);
};
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, file);

async function main() {
  const { emptyDocument } = require('../mcp/document');
  const { parseWorkspaceBuild, stageWorkspaceBuild } = require('../mcp/workspace-build');
  const { renderRasterPreviews } = require('../mcp/raster-preview');
  const { renderPreview } = require('../mcp/preview');
  const input = path.resolve(root, process.argv[2] ?? 'mcp/tests/fixtures/reference-house.build.json');
  const output = path.resolve(root, 'artifacts/mcp-reference-audit/rendered', path.basename(input, '.json'));
  const result = stageWorkspaceBuild({ name: 'Reference regression', document: emptyDocument() }, parseWorkspaceBuild(fs.readFileSync(input, 'utf8')), true);
  const review = { ready: result.ready, readiness: result.readiness, review: result.review, requirements: result.requirements, routes: result.routes,
    source: path.relative(root, input), refs: result.refs };
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'review.json'), JSON.stringify(review, null, 2));
  fs.writeFileSync(path.join(output, 'document.json'), JSON.stringify(result.document, null, 2));
  for (const floor of result.document.projectFloorPlan.floors) {
    fs.writeFileSync(path.join(output, floor.label.replace(/\W+/g, '-') + '-plan_2d.svg'), renderPreview(result.document, floor.id, true));
    const rendered = await renderRasterPreviews(result.document, { floor: floor.id, views: ['plan_2d', 'cutaway'], size: 960 });
    for (const view of rendered.data.views) if (view.content_index) {
      const image = rendered.images[view.content_index - 1];
      fs.writeFileSync(path.join(output, floor.label.replace(/\W+/g, '-') + '-' + view.view + '.png'), Buffer.from(image.data, 'base64'));
    }
  }
  console.log(JSON.stringify({ ready: result.ready, blocking: result.review.blocking,
    failures: result.review.findings.filter(f => f.severity === 'blocking').map(f => ({ code: f.code, evidence: f.evidence, entity_ids: f.entity_ids })), output }));
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
