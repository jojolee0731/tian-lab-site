// npm ci --prefix scripts/tool-bundle --ignore-scripts, then node scripts/tool-bundle/bundle.mjs
import {createRequire} from 'node:module'
import {readFileSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('./',import.meta.url));
const {build}=createRequire(import.meta.url)('esbuild');
const licenses=['fflate','tiff','iobuffer'].map(dep=>{
 const root=dir+'node_modules/'+dep+'/';
 const meta=JSON.parse(readFileSync(root+'package.json','utf8'));
 return '/*! '+dep+' '+meta.version+'\n'+readFileSync(root+readdirSync(root).find(x=>/^licen[cs]e/i.test(x)),'utf8').replaceAll('*/','* /')+'\n*/';
});
await build({stdin:{contents:"export {zipSync, unzipSync} from 'fflate'; export {decode as decodeTiff} from 'tiff';",resolveDir:dir,loader:'js'},
 format:'esm',platform:'browser',target:'es2022',bundle:true,minify:true,legalComments:'none',banner:{js:licenses.join('\n')},
 outfile:dir+'../../members/vendor/local-formats.mjs'});
