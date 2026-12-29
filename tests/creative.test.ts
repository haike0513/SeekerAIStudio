import test from "node:test";
import assert from "node:assert/strict";
import {
  chapters,
  media,
  newProject,
  parseStory,
  reorder,
} from "../src/lib/creative.ts";
import { game, comic, archive } from "../src/lib/project-export.ts";
import JSZip from "jszip";
import { listOutputs } from "../src/lib/comfy-assets.ts";

test("只导入 ComfyUI 正式输出并按目录去重", () => {
  const clip = { filename: "片头.webm", type: "output", subfolder: "scene" };
  assert.deepEqual(
    listOutputs({
      job: {
        outputs: {
          save: {
            images: [
              clip,
              clip,
              { ...clip, type: "temp" },
              { ...clip, filename: "../x.png" },
              { ...clip, subfolder: "../x" },
            ],
          },
        },
      },
    }),
    [{ filename: "片头.webm", subfolder: "scene" }],
  );
});

test("八种媒体可独立改编并保留文稿", () => {
  const p = newProject("novel", "  星夜 ");
  p.drafts[3] = "未完待续";
  for (const k of media) {
    const next = newProject(k, "续作", p);
    assert.notEqual(next.id, p.id);
    assert.equal(next.drafts[0], "未完待续");
    next.drafts[3] = "结局";
    assert.equal(p.drafts[3], "未完待续");
  }
});
test("按一级标题分章，保留序言和二级标题", () => {
  assert.deepEqual(chapters("序言\n# 一\n## 小节\n正文\n# 二\n终", "书"), [
    { title: "书", content: "序言" },
    { title: "一", content: "## 小节\n正文" },
    { title: "二", content: "终" },
  ]);
});
test("拒绝断链、重名、无结局和不可达的场景", () => {
  for (const text of [
    "",
    "A／x／y>B",
    "A／x／y>A",
    "A／x／y>B\nB／b\nB／b",
    "A／x／y>B\nB／b\nC／c",
  ])
    assert.throws(() => parseStory(text));
});
test("游戏与预览页转义用户内容", async () => {
  const p = newProject("game", "<script>alert(1)</script>");
  p.drafts[3] = "A／</script><script>1／出发>B\nB／抵达";
  assert.equal(parseStory(p.drafts[3]).length, 2);
  assert.equal(game(p, "重来").match(/<script>/g)?.length, 1);
  const zip = await JSZip.loadAsync(
    await (await archive(p, "重来")).arrayBuffer(),
  );
  assert.ok(zip.file("game.html"));
  assert.doesNotMatch(
    await zip.file("index.html")!.async("string"),
    /alert\(1\)<\/script>/,
  );
});
test("素材重排不会改动原始顺序", async () => {
  const files = ["a", "b", "c"];
  assert.deepEqual(reorder(files, 2, -1), ["a", "c", "b"]);
  assert.deepEqual(reorder(files, 0, -1), files);
  await assert.rejects(comic([]));
});
