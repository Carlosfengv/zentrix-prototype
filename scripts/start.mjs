import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const [mode, ...options] = process.argv.slice(2);
const isDev = mode === '--dev';
const mockPrefill = process.env.MOCK_LOGIN_PREFILL === '1';
const hostname = mockPrefill ? '127.0.0.1' : process.env.PROTOTYPE_HOST ?? '0.0.0.0';
const port = process.env.PORT ?? '3050';
const hostOptions = ['--hostname', hostname];
const devOptions = mockPrefill ? [...options, ...hostOptions] : [...hostOptions, ...options];
const serverArgs = isDev
  ? ['node_modules/next/dist/bin/next', 'dev', '--port', port, ...devOptions]
  : ['.next/standalone/server.js'];

const server = spawn(process.execPath, serverArgs, {
  stdio: 'inherit',
  env: {
    ...process.env,
    HOSTNAME: hostname,
    PORT: port,
    MOCK_LOGIN_PREFILL: mockPrefill ? '1' : '0',
    ...(isDev ? {} : { MOCK_DATABASE_PATH: resolve(process.env.MOCK_DATABASE_PATH ?? '.data/prototype.sqlite') }),
  },
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => { process.exitCode = code ?? 0; });
