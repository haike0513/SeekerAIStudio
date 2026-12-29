import test from "node:test";
import assert from "node:assert/strict";
import { newProject } from "../src/lib/creative.ts";
import {
  paginate,
  missingArt,
  readBook,
  remapBook,
  frames,
  arrangements,
  paper,
} from "../src/lib/comic-layout.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

const first = new File(["1"], "1.png", { type: "image/png" });
const second = new File(["2"], "2.png", { type: "image/png" });
const music = new File(["3"], "3.wav", { type: "audio/wav" });
test("按标题和格数分页，忽略非图片，缺图保留提示词及对白", () => {
  const book = paginate(
    "# 开始\n夜景／来了／等一下\n\n街道\n天空\n# 尾声\n终点",
    [music, second, first],
    2,
  );
  assert.deepEqual(
    book.pages.map((s) => s.panels.map((p) => p.asset)),
    [[1, 2], [null], [null]],
  );
  assert.equal(book.pages[0].panels[0].text, "来了／等一下");
  assert.equal(missingArt(book), 2);
  assert.equal(book.pages[2].panels[0].prompt, "终点");
  assert.equal(paginate("", [], 1).pages.length, 1);
  assert.throws(() => paginate("", [], 0));
});
test("素材重排不改变画面，移除只清空图片引用", () => {
  const book = paginate("A／你好\nB", [first, second], 3);
  const sorted = remapBook(book, [first, second], [second, first]);
  assert.deepEqual(
    sorted.pages[0].panels.map((p) => p.asset),
    [1, 0],
  );
  const removed = remapBook(sorted, [second, first], [second]);
  assert.equal(removed.pages[0].panels[0].text, "你好");
  assert.equal(removed.pages[0].panels[0].asset, null);
  assert.equal(removed.selected, book.selected);
});
test("三种版式的单格到四格均在页面内且彼此留白", () => {
  for (const layout of arrangements)
    for (let i = 1; i <= 4; i++) {
      const boxes = frames({
        ...paginate("a\nb\nc\nd", [], i).pages[0],
        layout,
      });
      assert.equal(boxes.length, i);
      for (const [j, a] of boxes.entries()) {
        assert.ok(
          a.w > 0 &&
            a.h > 0 &&
            a.x > 0 &&
            a.y > 0 &&
            a.x + a.w < paper.width &&
            a.y + a.h < paper.height,
        );
        for (const b of boxes.slice(j + 1))
          assert.ok(
            a.x + a.w < b.x ||
              a.y + a.h < b.y ||
              b.x + b.w < a.x ||
              b.y + b.h < a.y,
          );
      }
    }
});
test("未完成的排版可恢复，拒绝错误素材、重复格号和非法坐标", async () => {
  const p = newProject("comic", "雨夜");
  p.comic = paginate("A／你好\nB", [], 3);
  assert.deepEqual((await restoreArchive(await archive(p, ""))).comic, p.comic);
  p.files = [music];
  const a = p.comic.pages[0].panels[0];
  for (const change of [
    { asset: 0 },
    { asset: 3 },
    { x: 101 },
    { focusY: NaN },
    { size: 100 },
    { style: "code" },
    { id: p.comic.pages[0].panels[1].id },
  ]) {
    const bad = structuredClone(p.comic);
    bad.pages[0].panels[0] = { ...a, ...change } as typeof a;
    assert.throws(() => readBook(bad, p));
  }
});
