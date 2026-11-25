import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
const failures=[];
async function scan(directory){
 for(const entry of await readdir(directory,{withFileTypes:true})){
  const file=join(directory,entry.name);
  if(entry.isDirectory())await scan(file);
  else if(/\.[cm]?[jt]sx?$/.test(file)){
   const source=await readFile(file,'utf8');
   if(/(?:from\s*|import\s*\()\s*["'](?:@docs\/|@zeron\/|[^"']*\/zeron-ui\/)/.test(source))failures.push(file);
  }
 }
}
await scan('src');
const manifest=JSON.parse(await readFile('package.json','utf8'));
for(const [name,version]of Object.entries({...manifest.dependencies,...manifest.devDependencies,...manifest.optionalDependencies}))if(/workspace:|link:|file:\.\.\//.test(version))failures.push(name+': '+version);
if(failures.length){console.error('External source dependency remains:',failures);process.exitCode=1;}else console.log('Independent source and dependency paths verified.');
