#!/usr/bin/env node
"use strict";

const acorn = require("acorn");
const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");

/**
 * Parse a first-party script and collect every function-like declaration,
 * including anonymous callbacks. Accept JSDoc attached to the function,
 * single variable declaration, property/method, assignment or IIFE owner.
 * @param {string} source JavaScript source, never executed.
 * @param {string} filename Relative source path for diagnostics.
 * @returns {Array<object>} Callable identity, location, digest and documentation status.
 */
function declarations(source, filename) {
  let comments = [];
  let tree;
  const options = {ecmaVersion: "latest", locations: true, allowHashBang: true};
  try {
    tree = acorn.parse(source, {...options, sourceType: "module", onComment: comments});
  } catch {
    comments = [];
    tree = acorn.parse(source, {...options, sourceType: "script", onComment: comments});
  }
  const records = [];
  /**
   * Check the nearest preceding comment, allowing only intervening whitespace
   * and opening parentheses. Do not treat regular block/line comments as JSDoc.
   * @param {number} offset Start of a possible documentation anchor.
   * @returns {boolean} Whether a nonempty JSDoc block owns that anchor.
   */
  function documented(offset) {
    let lo = 0, hi = comments.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (comments[mid].end <= offset) lo = mid + 1;
      else hi = mid;
    }
    const comment = comments[lo - 1];
    return !!comment && comment.type === "Block" &&
      source.startsWith("/**", comment.start) &&
      /[^\s*]/.test(comment.value) &&
      /^[\s(]*$/.test(source.slice(comment.end, offset));
  }

  /**
   * Visit a syntax node and record any callable declaration or expression.
   * @param {object} node Acorn AST node.
   * @param {Array<object>} ancestors Parent nodes in root-to-leaf order.
   */
  function visit(node, ancestors) {
    if (!node || typeof node.type !== "string") return;
    if (["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)) {
      let owner = node;
      let name = node.id?.name || "<callback>";
      const anchors = [node.start];
      for (let i = ancestors.length - 1; i >= 0; i--) {
        const parent = ancestors[i];
        if (parent.type === "CallExpression" && parent.callee === owner) {
          owner = parent;
        } else if (parent.type === "VariableDeclarator" && parent.init === owner) {
          name = parent.id.name || name;
          owner = parent;
        } else if (parent.type === "VariableDeclaration" && parent.declarations.length === 1 && parent.declarations[0] === owner) {
          owner = parent;
        } else if (["Property", "MethodDefinition", "PropertyDefinition"].includes(parent.type) && parent.value === owner) {
          name = parent.key.name || String(parent.key.value ?? name);
          owner = parent;
        } else if (parent.type === "AssignmentExpression" && parent.right === owner) {
          name = source.slice(parent.left.start, parent.left.end).slice(0, 120);
          owner = parent;
        } else if ((parent.type === "ExportNamedDeclaration" || parent.type === "ExportDefaultDeclaration") && parent.declaration === owner) {
          owner = parent;
        } else {
          break;
        }
        anchors.push(owner.start);
      }
      let hasDoc = false;
      for (const anchor of anchors) {
        if (documented(anchor)) { hasDoc = true; break; }
      }
      const digest = crypto.createHash("sha256").update(source.slice(owner.start, owner.end)).digest("hex");
      records.push({path: filename, name, line: node.loc.start.line, digest, documented: hasDoc});
    }
    for (const key of Object.keys(node)) {
      if (key === "loc") continue;
      const child = node[key];
      if (Array.isArray(child)) {
        for (const item of child) visit(item, [...ancestors, node]);
      } else if (child && typeof child === "object" && child.type) {
        visit(child, [...ancestors, node]);
      }
    }
  }
  visit(tree, []);
  return records;
}

/** Read the explicit file list from stdin and emit JSON records without running project scripts. */
function main() {
  const request = JSON.parse(fs.readFileSync(0, "utf8"));
  const output = [];
  for (const file of request.files) {
    output.push(...declarations(fs.readFileSync(path.join(request.root, file), "utf8"), file));
  }
  process.stdout.write(JSON.stringify(output));
}

if (require.main === module) main();
module.exports = {declarations};
