import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
const server=spawn(process.execPath,['.next/standalone/server.js'],{
 stdio:'inherit',env:{...process.env,HOSTNAME:process.env.PROTOTYPE_HOST??'0.0.0.0',PORT:process.env.PORT??'3050',MOCK_DATABASE_PATH:resolve(process.env.MOCK_DATABASE_PATH??'.data/prototype.sqlite')},
});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.kill(signal));
server.on('exit',code=>{process.exitCode=code??0;});
