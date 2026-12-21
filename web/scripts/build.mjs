import { build } from "esbuild";
import { cp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../",import.meta.url)));
const base = await readFile("../index.html","utf8");
if (!base.includes('data-service="local"')) throw new Error("Missing public entry");
await rm("dist",{recursive:true,force:true});
await mkdir("dist/public",{recursive:true});
await cp("../public","dist/public",{recursive:true,filter:path=>!path.split("/").some(p=>p.startsWith(".")&&p!=="..")});
await writeFile("dist/index.html",base.replace(/  <script type="importmap">.+<\/script>\n/,''));
await build({entryPoints:["src/account.js"],bundle:true,minify:true,format:"esm",target:"es2020",outfile:"dist/public/account.js"});
await writeFile("dist/404.html",'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Страница не найдена · Toolgool</title><link rel="stylesheet" href="/public/style.css"><main class="gate"><h2>Страница не найдена<span>.</span></h2><a href="/" class="pill hot">На главную</a></main></html>');
