// Verify declarative layout and native disclosure, including fallback paths.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {auditFixture} from "./browser-fixture.mjs";

const output = await fs.mkdtemp(path.join(os.tmpdir(), "mnml-css-first-"));
let fixture;
try {
  fixture = await auditFixture("", output);
  const {send, ev, go, until, sleep, errors, outside} = fixture;
  const resize = (width, height) => send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: width < 600,
  });

  await go("/games/tetris/");
  const modern = await ev(
      'CSS.supports("(container-type: size) and (width: calc(1cqh * attr(width type(<number>), 1)))")');
  const boardFits = () => {
    const board = document.querySelector("#tetris-board");
    const stage = board.parentElement;
    const rect = board.getBoundingClientRect();
    const available = stage.getBoundingClientRect();
    const scale = Math.min(available.width / board.width,
        available.height / board.height);
    return rect.width > 0 && rect.height > 0 &&
        Math.abs(rect.width - board.width * scale) < 2 &&
        Math.abs(rect.height - board.height * scale) < 2 &&
        Math.abs(rect.left + rect.width / 2 -
            available.left - available.width / 2) < 2 &&
        Math.abs(rect.top + rect.height / 2 -
            available.top - available.height / 2) < 2;
  };
  for (const [width, height] of [
    [320, 480], [393, 873], [412, 915], [740, 393], [1280, 900],
  ]) {
    await resize(width, height);
    const count = await ev("TetrisProjections.options.length");
    for (let i = 0; i < count; i++) {
      await ev('document.querySelector("#projection-next").click()');
      await until("(" + boardFits.toString() + ")()", "Board fit");
      if (modern) {
        assert.equal(await ev(
            'document.querySelector("#tetris-board").style.width'), "");
        assert.equal(await ev(
            'document.querySelector("#tetris-board").style.height'), "");
      }
    }
  }
  console.log("PASS: 18 projections × 5 viewports; intrinsic aspect and centered fit");

  async function checkMenus(native) {
    await ev(`(() => {
      const fixture = document.createElement("section");
      fixture.id = "menu-fixture";
      const command = () => {
        const button = document.createElement("button");
        button.textContent = "Run fixture";
        button.onclick = () => window.fixtureActions++;
        return button;
      };
      window.fixtureActions = 0;
      fixture.append(AppUI.menu("First menu", [command(), command()]),
          AppUI.menu("Second menu", [command(), command()]));
      document.body.append(fixture);
      fixture.children[0].open = true;
    })()`);
    // Legacy toggle events are delivered asynchronously. Simulate separate
    // user interactions rather than two programmatic opens in one task.
    if (!native) await sleep(80);
    await ev('document.querySelector("#menu-fixture").children[1].open = true');
    await until('!document.querySelector("#menu-fixture").children[0].open',
        "Exclusive menus");
    assert.equal(await ev(
        'document.querySelector("#menu-fixture").children[1].open'), true);
    assert.equal(await ev(
        'document.querySelector("#menu-fixture details").getAttribute("name")'),
        native ? "mnml-action-menu" : null);
    assert.equal(await ev(`(() => {
      const buttons = [...document.querySelectorAll("#menu-fixture details[open] button")];
      return buttons.length === 2 &&
          getComputedStyle(buttons[0]).boxShadow.includes("0px -1px 0px 0px inset") &&
          getComputedStyle(buttons[1]).boxShadow === "none" &&
          buttons.every(button => button.getBoundingClientRect().height >= 44);
    })()`), true, "Contextual menu entry separator and touch targets");
    await ev('document.querySelector("#menu-fixture details[open] button").click()');
    assert.equal(await ev("window.fixtureActions"), 1);
    assert.equal(await ev('!!document.querySelector("#menu-fixture details[open]")'),
        false);
    await ev('document.querySelector("#menu-fixture details").open = true');
    await ev("document.body.click()");
    assert.equal(await ev('!!document.querySelector("#menu-fixture details[open]")'),
        false);
    await send("Input.dispatchKeyEvent", {
      type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9,
    });
    await send("Input.dispatchKeyEvent", {
      type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9,
    });
    await ev('document.querySelector("#menu-fixture summary").focus()');
    assert.equal(await ev(`(() => {
      const summary = document.querySelector("#menu-fixture summary");
      return summary.matches(":focus-visible") &&
          getComputedStyle(summary).outlineStyle !== "none" &&
          getComputedStyle(summary).outlineWidth === "2px";
    })()`), true, "Keyboard-visible menu focus");
    await ev('document.querySelector("#menu-fixture details").open = true');
    await ev('document.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape", bubbles:true}))');
    assert.equal(await ev(
        'document.activeElement === document.querySelector("#menu-fixture summary")'),
        true);
    assert.equal(await ev('!!document.querySelector("#menu-fixture details[open]")'),
        false);
    await ev('document.querySelector("#menu-fixture details").open = true');
    assert.equal(await ev("peaBack()"), true);
    assert.equal(await ev('!!document.querySelector("#menu-fixture details[open]")'),
        false);
    await ev('document.querySelector("#menu-fixture").remove()');
  }
  const native = await ev('"name" in HTMLDetailsElement.prototype');
  await checkMenus(native);
  console.log("PASS: shared menu exclusivity, command, outside, Escape and Back");

  await resize(393, 873);
  await go("/media/#images");
  const staticGroups = await ev(`(async () => {
    const source = await (await fetch("/media/")).text();
    const html = new DOMParser().parseFromString(source, "text/html");
    return [...html.querySelectorAll(".image-options")].every(panel =>
      panel.firstElementChild?.classList.contains("media-option-body")) &&
      html.querySelectorAll(".media-option-body").length === 12;
  })()`);
  assert.equal(staticGroups, true);
  assert.equal(await ev(
      'document.querySelectorAll(".media-option-body").length'), 12);
  assert.equal(await ev(`(async () => {
    const image = document.createElement("canvas");
    image.width = 640;
    image.height = 480;
    const blob = await new Promise(resolve => image.toBlob(resolve, "image/png"));
    return MediaImports.image(new File([blob], "fixture.png", {type:"image/png"}));
  })()`), true);
  for (const [width, height] of [[320, 480], [393, 873], [740, 393]]) {
    await resize(width, height);
    for (const mode of ["crop", "rotate", "adjust", "filters"]) {
      await ev('document.querySelector("#tool-' + mode + '").click()');
      await sleep(60);
      assert.equal(await ev(`(() => {
        const stage = document.querySelector("#images .media-stage").getBoundingClientRect();
        const editor = document.querySelector("#image-tools").getBoundingClientRect();
        const footer = document.querySelector("#image-actions").getBoundingClientRect();
        return stage.height > 0 && stage.width > 0 &&
          stage.bottom <= footer.top + 1 &&
          (stage.bottom <= editor.top + 1 || stage.right <= editor.left + 1);
      })()`), true, mode + " " + width + "x" + height);
    }
  }
  assert.equal(await ev(`(() => {
    const status = document.createElement("span");
    status.className = "media-status";
    document.querySelector("#filters-options .media-option-body").append(status);
    const empty = getComputedStyle(status).display === "none";
    status.textContent = "Fixture description";
    const visible = getComputedStyle(status).display !== "none";
    status.remove();
    return empty && visible;
  })()`), true);
  assert.equal(await ev(`(() => {
    const glyphs = [...document.querySelectorAll("svg.fa-icon use[href^='#media-glyph-']")];
    return glyphs.length === 18 &&
        glyphs.every(node => document.querySelector(node.getAttribute("href"))?.localName === "symbol");
  })()`), true, "Repeated Media glyphs resolve to shared geometry");
  console.log("PASS: static Media control groups, flexible stage, shared SVG glyphs");
  assert.equal(await ev(`(() => {
    const rows = [...document.querySelectorAll(".media-views")]
        .filter(row => row.getBoundingClientRect().height > 0);
    return rows.length >= 2 && rows.every(row =>
        getComputedStyle(row).boxShadow.includes("0px -1px 0px 0px inset") &&
        [...row.querySelectorAll("button:not([hidden])")].every(button =>
          button.getBoundingClientRect().height >= 44));
  })()`), true, "Media menu and submenu row separators preserve touch targets");
  console.log("PASS: neutral menu/submenu separators without extra row height");

  // Exercise the compatibility branches even on a modern Chromium. This
  // simulates feature detection, not a complete older-WebView test.
  await send("Page.addScriptToEvaluateOnNewDocument", {source: `
    const originalSupports = CSS.supports.bind(CSS);
    CSS.supports = (...args) => args.length === 1 &&
      args[0].includes("attr(width type(<number>)") ? false :
      originalSupports(...args);
    delete HTMLDetailsElement.prototype.name;
  `});
  await resize(393, 873);
  await go("/games/tetris/");
  await until("(" + boardFits.toString() + ")()", "Fallback board fit");
  assert.notEqual(await ev(
      'document.querySelector("#tetris-board").style.width'), "");
  await resize(740, 393);
  await until("(" + boardFits.toString() + ")()", "Fallback resized board fit");
  await checkMenus(false);
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  console.log("PASS: simulated older-engine board sizing and menu fallback");
} finally {
  await fixture?.close();
  await fs.rm(output, {recursive: true, force: true});
}
