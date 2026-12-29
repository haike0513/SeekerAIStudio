import test from "node:test";
import assert from "node:assert/strict";
import { newProject, type Project } from "../src/lib/creative.ts";
import { paginate } from "../src/lib/comic-layout.ts";
import { episode } from "../src/lib/timeline.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";
import {
  completePictures,
  pictureOutputs,
  planPictures,
  readPicturePlan,
  readScenePictures,
  sceneImages,
  validPictures,
  type PictureJob,
} from "../src/lib/picture-plan.ts";

const a = new File(["a"], "a.png", { type: "image/png" });
const b = new File(["b"], "b.png", { type: "image/png" });
function submit(p: Project): PictureJob {
  const plan = planPictures(p);
  const job: PictureJob = {
    ...plan,
    id: "local",
    state: "waiting",
    baseUrl: "http://localhost:8188",
    nodes: plan.rows.map((_, i) => String(99 - i)),
  };
  p.pictureJobs = [job];
  return job;
}

test("绘图清单快照勾选设定，限制每批数量、尺寸和种子", () => {
  const p = newProject("image", "绘图");
  p.references = [
    { kind: "style", name: "色调", notes: "蓝灰色", active: true },
  ];
  p.drafts[3] = Array.from({ length: 25 }, (_, i) => "景色" + i).join("\n");
  const plan = planPictures(p);
  assert.match(plan.rows[0].prompt, /蓝灰色/);
  assert.ok(validPictures(plan));
  assert.ok(!plan.rows[24].enabled);
  plan.rows[24].enabled = true;
  assert.ok(!validPictures(plan));
  plan.rows.pop();
  assert.ok(!validPictures({ ...plan, width: 257 }));
  plan.rows[0].seed = -1;
  assert.ok(!validPictures(plan));
  assert.throws(() => readPicturePlan(plan));
});
test("根据保存节点关联乱序输出，部分失败与等待状态保持区别", () => {
  const p = newProject("image", "绘图");
  p.drafts[3] = "海\n岸";
  const job = submit(p);
  const image = (filename: string) => ({
    images: [{ type: "output", filename }],
  });
  assert.equal(pictureOutputs({}, job), undefined);
  assert.equal(
    pictureOutputs({ local: { status: { completed: false } } }, job),
    undefined,
  );
  const data = {
    local: {
      status: { completed: true },
      outputs: {
        "98": image("b.png"),
        "99": image("a.png"),
        "26": image("other.png"),
      },
    },
  };
  assert.deepEqual(
    pictureOutputs(data, job)?.assets.map((i) => i?.filename),
    ["a.png", "b.png"],
  );
  const failed = {
    local: {
      status: { status_str: "error", completed: false },
      outputs: { "98": image("b.png") },
    },
  };
  assert.deepEqual(
    pictureOutputs(failed, job)?.assets.map((i) => i?.filename),
    [undefined, "b.png"],
  );
  const partial = completePictures(p, job, [undefined, b]);
  assert.equal(partial.pictureJobs?.[0].state, "error");
  assert.deepEqual(partial.files, [b]);
  assert.equal(partial.pictureJobs?.[0].results?.[0], null);
});
test("漫画回填保护已修改、已配图的分格，重复事件不会重复导入", () => {
  const p = newProject("comic", "风");
  p.comic = paginate("风\n雨\n雾", [], 3);
  const job = submit(p);
  p.comic.pages[0].panels[1].prompt = "改稿";
  p.files = [b];
  p.comic.pages[0].panels[2].asset = 0;
  const changed = completePictures(p, job, [a, b, a]);
  assert.deepEqual(
    changed.comic?.pages[0].panels.map((x) => x.asset),
    [1, null, 0],
  );
  assert.equal(completePictures(changed, job, [a, b, a]), changed);
  job.state = "paused";
  assert.equal(completePictures(p, job, [a, b, a]), p);
});
test("原分集收到按清单顺序排列的镜头，原集删除后只入库", () => {
  const p = newProject("series", "海风");
  const first = episode("一", "早上\n黄昏"),
    second = episode("二", "夜");
  p.timeline = { active: first.id, episodes: [first, second] };
  const job = submit(p);
  p.timeline.active = second.id;
  assert.deepEqual(
    completePictures(p, job, [a, b]).timeline?.episodes.map((e) =>
      e.clips.map((c) => c.asset),
    ),
    [[0, 1], []],
  );
  p.timeline.episodes = [second];
  assert.equal(
    completePictures(p, job, [a, b]).timeline?.episodes[0].clips.length,
    0,
  );
});
test("批量插图不会写入已改名或已手动插图的章节", () => {
  const p = newProject("ebook", "书");
  p.drafts[3] = "# 清晨\n海滩\n# 夜晚\n灯塔";
  const job = submit(p);
  p.drafts[3] = p.drafts[3].replace("夜晚", "黄昏");
  const result = completePictures(p, job, [a, b]);
  assert.match(result.drafts[3], /!\[清晨\]\(assets\/1.png\)/);
  assert.doesNotMatch(result.drafts[3], /2.png/);
  p.drafts[3] = "# 清晨\n![现有](assets/3.png)";
  assert.equal(completePictures(p, job, [a, b]).drafts[3], p.drafts[3]);
});
test("游戏单独配图能保留手动图片，项目包仅恢复清单与落点，不启动任务", async () => {
  const p = newProject("game", "岛");
  p.drafts[3] = "岛／甲／前进>城\n城／乙";
  p.files = [a];
  const job = submit(p);
  p.picturePlan = planPictures(p);
  assert.equal(job.rows.length, 1);
  const result = completePictures(p, job, [b]);
  assert.deepEqual(sceneImages(result, ["城", "岛"]), [1, 0]);
  assert.throws(() => readScenePictures([{ name: "城", asset: 9 }], result));
  const restored = await restoreArchive(await archive(result, "重来"));
  assert.deepEqual(restored.scenePictures, result.scenePictures);
  assert.deepEqual(restored.picturePlan, p.picturePlan);
  assert.equal(restored.pictureJobs, undefined);
  job.assign = false;
  assert.deepEqual(sceneImages(completePictures(p, job, [b]), ["城", "岛"]), [
    undefined,
    0,
  ]);
});
