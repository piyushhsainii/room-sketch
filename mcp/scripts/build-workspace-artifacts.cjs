// Build and review a local workspace with the same engine used by MCP. No account writes.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function(name, ...args) {
  if (name.startsWith('@/')) name = path.join(root, name.slice(2));
  if (name === 'server-only') name = path.join(root, 'mcp/tests/server-only.cjs');
  return resolve.call(this, name, ...args);
};
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, file);

async function main() {
  const input = path.resolve(process.argv[2] ?? 'examples/doraemon-house.build.json');
  const output = path.resolve(process.argv[3] ?? 'artifacts/doraemon-house');
  const { parseWorkspaceBuild, stageWorkspaceBuild } = require('../workspace-build');
  const { emptyDocument } = require('../document');
  const { renderRasterPreviews } = require('../raster-preview');
  const { buildProjectExport } = require('../project-export');
  const result = stageWorkspaceBuild({ name: 'Doraemon House', document: emptyDocument() }, parseWorkspaceBuild(fs.readFileSync(input, 'utf8')), true);
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'document.json'), JSON.stringify(result.document, null, 2));
  fs.writeFileSync(path.join(output, 'review.json'), JSON.stringify({ ready: result.ready, review: result.review, requirements: result.requirements, unresolved: result.unresolved }, null, 2));
  const exterior = await renderRasterPreviews(result.document, { views: ['exterior'], size: 1024 });
  if (exterior.images[0]) fs.writeFileSync(path.join(output, 'house-exterior.png'), Buffer.from(exterior.images[0].data, 'base64'));
  for (const floor of result.document.projectFloorPlan.floors) {
    const preview = await renderRasterPreviews(result.document, { floor: floor.id, views: ['plan_2d', 'cutaway', 'iso_3d'], size: 1024 });
    preview.images.forEach((image, index) => fs.writeFileSync(path.join(output, `${floor.label.replace(/\W+/g, '-').toLowerCase()}-${preview.data.views[index].view}.png`), Buffer.from(image.data, 'base64')));
    fs.writeFileSync(path.join(output, `${floor.label.replace(/\W+/g, '-').toLowerCase()}.pdf`), await buildProjectExport(result.document, 'Doraemon House', 'pdf', floor.id));
  }
  fs.writeFileSync(path.join(output, 'house.glb'), await buildProjectExport(result.document, 'Doraemon House', 'glb'));
  console.log(JSON.stringify({ ready: result.ready, blocking: result.review.blocking, findings: result.review.findings, unresolved: result.unresolved, output }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
