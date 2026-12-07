"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root,"apps/launcher/index.html"),"utf8");
const files = [...html.matchAll(/<script[^>]*src="(\/shared\/ui(?:-[^"]+)?\.js)"[^>]*><\/script>/g)]
  .map(match=>match[1]);
if(files.length!==6 || files.at(-1)!=="/shared/ui.js")throw Error("AppUI load order");
module.exports = function loadAppUI(context,alias="ui"){
  for(const file of files)vm.runInContext(fs.readFileSync(path.join(root,file),"utf8"),context,{filename:file});
  context[alias]=vm.runInContext("AppUI",context);
};
