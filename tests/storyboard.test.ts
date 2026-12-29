import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { newProject, type Project } from "../src/lib/creative.ts";
import {
  boardContext,
  boardPrompt,
  parseBoard,
  readBoard,
  scriptBoard,
  insertShot,
} from "../src/lib/storyboard.ts";
import { episode, makeClip } from "../src/lib/timeline.ts";
import { shotRows } from "../src/lib/motion.ts";
import { captionLines } from "../src/lib/dubbing.ts";
import {
  planPictures,
  completePictures,
  type PictureJob,
} from "../src/lib/picture-plan.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

const image = new File(["image"], "coast.png", { type: "image/png" });
const script = "海边\n阿月：出发吧。\n天色渐明";
function setup() {
  const p = newProject("series", "同行");
  p.references = [
    { kind: "character", name: "阿月", notes: "红色围巾", active: true },
    { kind: "character", name: "小星", notes: "绿色背包", active: true },
    { kind: "place", name: "海边", notes: "黑色礁石", active: true },
    { kind: "style", name: "色彩", notes: "低饱和", active: true },
    { kind: "style", name: "废稿", notes: "不采用", active: false },
  ];
  const ep = episode("第一集", script);
  ep.board = scriptBoard(p, script);
  const other = episode("第二集", "不同的剧本");
  p.timeline = { episodes: [ep, other], active: ep.id };
  return { p, ep, other };
}
function start(p: Project): PictureJob {
  const plan = planPictures(p);
  const job: PictureJob = {
    ...plan,
    id: crypto.randomUUID(),
    baseUrl: "local",
    state: "waiting",
    nodes: plan.rows.map((_, i) => String(i + 1)),
  };
  p.pictureJobs = [job];
  return job;
}
test("逐行分镜只引用出场角色和场景，启用的风格跨镜头生效", () => {
  const { p, ep } = setup();
  const prompts = ep.board!.map((s) => boardPrompt(p, s));
  assert.match(prompts[0], /黑色礁石/);
  assert.doesNotMatch(prompts[0], /红色围巾/);
  assert.match(prompts[1], /红色围巾/);
  assert.ok(
    prompts.every(
      (s) =>
        s.includes("低饱和") &&
        !s.includes("绿色背包") &&
        !s.includes("不采用"),
    ),
  );
  assert.equal(ep.board![1].caption, "阿月：出发吧。");
});
test("AI 输出校验数量、引用、台词与时长，拒绝夹带重复镜头标识的项目包", () => {
  const { p, ep } = setup();
  const context = boardContext(p, ep, 1);
  assert.doesNotMatch(JSON.stringify(context), /不同的剧本|不采用/);
  const row = {
    still: "礁石旁",
    motion: "推镜",
    seconds: 6,
    caption: "阿月：出发吧。",
    references: [0, 2],
  };
  const [shot] = parseBoard(
    "\x60\x60\x60json\n" + JSON.stringify({ shots: [row] }) + "\n\x60\x60\x60",
    context,
  );
  assert.match(boardPrompt(p, shot), /红色围巾[^]*黑色礁石/);
  for (const change of [
    { caption: "新增台词" },
    { references: [-1] },
    { seconds: 16 },
    { motion: "" },
  ]) {
    assert.throws(() =>
      parseBoard(JSON.stringify([{ ...row, ...change }]), context),
    );
  }
  assert.throws(() => parseBoard("[]", context));
  assert.throws(() => readBoard([shot, shot]));
});
test("补绘缺失分镜后恢复顺序、对白与运动设置，切集不改变回填目标", () => {
  const { p, ep, other } = setup();
  ep.board![1].motion = "摇向海面";
  ep.board![1].seconds = 8;
  const job = start(p);
  p.timeline!.active = other.id;
  const part = completePictures(p, job, [image, undefined, image]);
  assert.equal(part.timeline!.active, other.id);
  assert.equal(part.timeline!.episodes[1].clips.length, 0);
  part.timeline!.active = ep.id;
  const retry = start(part);
  assert.equal(retry.rows.length, 1);
  const done = completePictures(part, retry, [image]);
  const result = done.timeline!.episodes[0];
  assert.deepEqual(
    result.clips.map((c) => c.boardId),
    ep.board!.map((s) => s.id),
  );
  assert.equal(captionLines(result)[0].text, "出发吧。");
  const motion = shotRows(done, false)[1].shot;
  assert.match(motion.prompt, /摇向海面/);
  assert.equal(motion.seconds, 8);
  assert.equal(planPictures(done).rows.length, 0);
});
test("等待时修改画面或手动绑定图片，后台结果不会覆盖或重复入轨", () => {
  const { p, ep } = setup();
  const job = start(p);
  ep.board![0].still = "全新画面";
  ep.clips = insertShot(p, ep, ep.board![1].id, makeClip(0, image, null), 3)!;
  p.files = [image];
  const done = completePictures(p, job, [image, image, image]);
  assert.deepEqual(
    done.pictureJobs![0].results!.map((v) => v?.assigned),
    [false, false, true],
  );
  assert.equal(done.files.length, 4);
  assert.equal(done.timeline!.episodes[0].clips[0].asset, 0);
});
test("离线分镜页安全引用素材并转义台词，项目包恢复待绘制项", async () => {
  const { p, ep } = setup();
  ep.board![0].caption = "<script>invalid()</script>";
  p.files = [image];
  ep.clips = insertShot(p, ep, ep.board![0].id, makeClip(0, image, null), 5)!;
  p.picturePlan = planPictures(p);
  const data = await archive(p, "demo");
  const zip = await JSZip.loadAsync(await data.arrayBuffer());
  const html = await zip.file("edits/001/storyboard.html")!.async("text");
  assert.match(html, /\.\.\/\.\.\/assets\/1.png/);
  assert.match(html, /00:00:05,000/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  const restored = await restoreArchive(data);
  assert.deepEqual(restored.timeline, p.timeline);
  assert.deepEqual(restored.picturePlan, p.picturePlan);
});
