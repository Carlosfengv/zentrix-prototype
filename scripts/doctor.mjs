import { spawn } from 'node:child_process';
const server=spawn(process.execPath,['scripts/serve-registry.mjs'],{stdio:['ignore','pipe','inherit']});
let child;
server.stdout.once('data',()=>{child=spawn(process.execPath,['node_modules/zeron-ui/src/index.js','doctor','--check','--registry','http://127.0.0.1:3051'],{stdio:'inherit'});child.on('exit',code=>{server.kill();process.exitCode=code??1;});});
server.on('exit',code=>{if(!child&&code)process.exitCode=code;});
