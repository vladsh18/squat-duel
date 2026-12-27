// npm start: runs the start file of this system. Each one starts a local server and opens the game.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const at = name => fileURLToPath(new URL(`../${name}`, import.meta.url));
const run = (program, args, name, open) => ({ program, file: at(name), args: [...args, at(name)], open });

export function starter(system){
  if (system === 'darwin') return run('/bin/zsh', [], 'Start Squat Duel (Mac).command');
  if (system === 'win32') return run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'], 'tools/serve.ps1');
  return run('perl', [], 'tools/serve.pl', ['xdg-open', 'http://localhost:8777']);
}

if (process.argv[1] === fileURLToPath(import.meta.url)){
  const { program, args, open } = starter(process.platform);
  const game = spawn(program, args, { stdio: 'inherit' });
  game.on('error', () => { console.error(`Could not run ${program}. Is it installed?`); process.exitCode = 1; });
  game.on('exit', code => { process.exitCode = code ?? 0; });
  process.on('SIGINT', () => {});                      // Ctrl+C reaches the server too. Wait for it to stop
  if (open) setTimeout(() => spawn(open[0], open.slice(1), { stdio: 'ignore' }).on('error', () => {}), 500);
}
