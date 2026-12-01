import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Build the tested source tree. Never deploy a divergent handwritten copy from .release.
const root = fileURLToPath(new URL('../', import.meta.url));
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'build', '--webpack'], {
  cwd: root, env: process.env, windowsHide: true, stdio: 'inherit',
});
child.on('exit', code => { process.exitCode = code ?? 1; });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
