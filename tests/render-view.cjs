"use strict";
const {execFileSync} = require("node:child_process");
const path = require("node:path");
module.exports = file => execFileSync("python3", [
  "-c", "import sys; from shared.views import render_view; sys.stdout.buffer.write(render_view(sys.argv[1]))",
  file
], {cwd:path.join(__dirname,".."),encoding:"utf8"});
