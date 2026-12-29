import { test } from "node:test";
import assert from "node:assert/strict";
import { media, newProject, type Medium } from "../src/lib/creative.ts";
import {
  adaptationInput,
  adaptationIssue,
  makeAdaptation,
  localAdaptation,
  sourceText,
  parseAdaptation,
  type Adaptation,
} from "../src/lib/adaptation.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

function setup() {
  const p = newProject("novel", "渡口");
  p.author = "齐";
  p.files = [
    new File(["unused"], "music.wav", { type: "audio/wav" }),
    new File(["image"], "cast.png", { type: "image/png" }),
  ];
  p.references = [
    {
      name: "阿川",
      kind: "character",
      active: true,
      asset: 1,
      notes: "蓝外套",
    },
    { name: "未公开", notes: "删节", kind: "place", active: false },
  ];
  p.drafts = [
    "构思",
    "大纲",
    "",
    "# 潮起\n阿川在码头／船来了\n# 潮落\n小船靠岸",
  ];
  return p;
}
function row(kind: Medium): Adaptation {
  return {
    kind,
    selected: true,
    name: "渡口 · " + kind,
    script: "",
    concept: "",
    outline: "",
  };
}

test("八种改编可独立存档恢复，设定图不会占用正式插图位置", async () => {
  const source = setup(),
    text = sourceText(source);
  for (const kind of media) {
    const target = {
      ...row(kind),
      ...localAdaptation(text, row(kind), "继续"),
    };
    assert.equal(adaptationIssue(target), undefined, kind);
    const p = makeAdaptation(source, text, target, "zh-CN");
    assert.notEqual(p.id, source.id);
    assert.equal(p.author, source.author);
    assert.equal(p.files.length, 1);
    assert.equal(p.references![0].asset, 0);
    assert.equal(p.jobs, undefined);
    assert.equal(p.pictureJobs, undefined);
    if (kind === "music") {
      assert.equal(p.generation?.lyrics, "阿川在码头／船来了\n小船靠岸");
      assert.equal(p.generation?.kind, "music");
    } else assert.ok(p.picturePlan!.rows.length >= 2, kind);
    if (kind === "series") {
      const eps = p.timeline!.episodes;
      assert.equal(eps.length, 2);
      assert.equal(eps[0].board![0].refs.length, 1);
      assert.equal(eps[1].board![0].refs.length, 0);
      assert.deepEqual(
        p.picturePlan!.rows.map(
          (r) => r.target.kind === "episode" && r.target.id,
        ),
        eps.map((ep) => ep.id),
      );
    }
    if (kind === "comic") {
      assert.equal(p.comic?.pages.length, 2);
      assert.equal(p.comic?.pages[0].panels[0].text, "船来了");
      assert.equal(p.comic?.pages[0].panels[0].asset, null);
    }
    if (kind === "game") assert.equal(p.picturePlan!.rows.length, 3);
    if (kind === "novel" || kind === "ebook")
      assert.equal(p.publication?.cover, null);
    const copy = await restoreArchive(await archive(p, "demo"));
    assert.deepEqual(copy.drafts, p.drafts);
    assert.deepEqual(copy.picturePlan, p.picturePlan);
    p.references![0].name = "另一个人";
  }
  assert.equal(source.references![0].name, "阿川");
  assert.equal(source.references![0].asset, 1);
});

test("改编输入只含指定底稿和启用的文字设定，拒绝模型格式错误", () => {
  const p = setup();
  const input = adaptationInput(p, "自选段落", row("comic"), "zh-CN", []);
  assert.match(input.prompt, /阿川/);
  assert.doesNotMatch(input.prompt, /未公开|asset|码头|cast.png|music.wav/);
  const valid = { concept: "a", outline: "b", script: "c" };
  assert.deepEqual(
    parseAdaptation("```json\n" + JSON.stringify(valid) + "\n```"),
    valid,
  );
  for (const s of [
    "{}",
    "[]",
    "error",
    JSON.stringify({ ...valid, script: " " }),
  ])
    assert.throws(() => parseAdaptation(s));
  p.drafts[3] = "![图注](assets/2.png)";
  assert.equal(sourceText(p), "图注");
});

test("无效分支、空章节和缺少画面的草稿均不能创建", () => {
  for (const [kind, script] of [
    ["game", "A／正文／下一步>B"],
    ["series", "镜头"],
    ["novel", "# 标题\n"],
    ["comic", "／只有对白"],
  ] as const) {
    const target = { ...row(kind), script };
    assert.ok(adaptationIssue(target));
    assert.throws(() => makeAdaptation(setup(), "底稿", target, "zh-CN"));
  }
});

test("分集绘图默认只启用前 24 项，保留所有后续镜头", () => {
  const script = "# 一\n" + "海面\n".repeat(20) + "# 二\n" + "船\n".repeat(15);
  const p = makeAdaptation(
    setup(),
    "底稿",
    { ...row("series"), script },
    "zh-CN",
  );
  assert.equal(p.picturePlan?.rows.length, 35);
  assert.equal(p.picturePlan?.rows.filter((r) => r.enabled).length, 24);
});
