import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
const {environment}=JSON.parse(await fs.readFile('.factory/social-visuals-regeneration/qa/.local/fixture.json','utf8'));
const child=spawn(process.execPath,['--import','tsx','.factory/social-visuals-regeneration/qa/run-job-core.mjs',...process.argv.slice(2)],{env:environment,stdio:'inherit'});
child.on('exit',code=>{process.exitCode=code??1});
