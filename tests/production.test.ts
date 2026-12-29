import { test } from "node:test";
import assert from "node:assert/strict";
import { newProject } from "../src/lib/creative.ts";
import { makeAdaptation } from "../src/lib/adaptation.ts";
import { completePictures, type PictureJob } from "../src/lib/picture-plan.ts";
import { draftFor } from "../src/lib/media-jobs.ts";
import {
  productionRows,
  sameWork,
  motionIntent,
  followUpShots,
} from "../src/lib/production.ts";
import { deliveryFormat, deliveryBundle } from "../src/lib/delivery.ts";
import JSZip from "jszip";

function setup() {
  const script = "# 海\n退潮\n# 山\n日落";
  const p = makeAdaptation(
    newProject("novel", "山海"),
    script,
    {
      kind: "series",
      name: "山海",
      selected: true,
      concept: "",
      outline: "",
      script,
    },
    "zh-CN",
  );
  const plan = p.picturePlan!;
  const job: PictureJob = {
    ...plan,
    baseUrl: "local",
    id: "a",
    nodes: ["1", "3"],
    state: "waiting",
  };
  const images = ["a", "b"].map(
    (n) => new File([n], n + ".png", { type: "image/png" }),
  );
  const intent = motionIntent(p, plan)!;
  return { p, plan, job, images, intent };
}

test("跨集自动动画必须匹配首次批准的分镜、动态参数和本次生成的文件", () => {
  const { p, job, images, intent } = setup();
  const done = completePictures({ ...p, pictureJobs: [job] }, job, images);
  const result = done.pictureJobs![0];
  const shots = followUpShots(done, result, images, intent);
  assert.equal(shots.length, 2);
  assert.deepEqual(
    shots.map((s) => s.episodeId),
    done.timeline!.episodes.map((e) => e.id),
  );
  assert.equal(deliveryFormat(done), "WebM");
  assert.equal(productionRows(done)[0].work, undefined);
  assert.equal(productionRows(done)[1].work?.kind, "shots");
  assert.deepEqual(
    followUpShots(done, result, [images[1], images[0]], intent),
    [],
  );
  done.timeline!.episodes[0].clips[0].motion!.prompt = "修改动作";
  assert.deepEqual(followUpShots(done, result, images, intent), []);
});

test("只重试缺图，不重复提交等待中和暂停中的任务，部分失败不启动视频", () => {
  const { p, job, images, intent } = setup();
  p.pictureJobs = [job];
  assert.ok(!productionRows(p)[0].work);
  job.state = "paused";
  assert.ok(!productionRows(p)[0].work);
  job.state = "waiting";
  const partial = completePictures(p, job, [images[0], undefined]);
  const row = productionRows(partial)[0];
  assert.equal(row.count, 1);
  assert.equal(row.total, 2);
  assert.ok(row.work?.kind === "pictures");
  assert.equal(row.work.plan.rows[0].prompt, job.rows[1].prompt);
  assert.deepEqual(
    followUpShots(partial, partial.pictureJobs![0], images, intent),
    [],
  );
  assert.equal(deliveryFormat(partial), undefined);
  const edited = { ...partial, picturePlan: { ...p.picturePlan!, width: 512 } };
  assert.equal(productionRows(edited)[0].count, 2);
  assert.ok(!sameWork(row, productionRows(edited)[0]));
  assert.ok(
    !sameWork(row, productionRows({ ...partial, files: [...images] })[0]),
  );
});

test("分镜在生成中变动时只保留素材，不对替换失败的静图生成视频", () => {
  const { p, job, images, intent } = setup();
  p.timeline!.episodes[1].board![0].still = "新镜头";
  const done = completePictures({ ...p, pictureJobs: [job] }, job, images);
  assert.equal(done.pictureJobs![0].results![1]?.assigned, false);
  assert.deepEqual(
    followUpShots(done, done.pictureJobs![0], images, intent),
    [],
  );
  assert.equal(done.files.length, 2);
});

test("音乐按参数与输出匹配，改种子或移除音轨可重新制作", () => {
  const p = newProject("music", "夜");
  p.drafts[3] = "小提琴";
  p.generation = draftFor(p, "music", 8);
  p.files = [new File(["a"], "a.wav", { type: "audio/wav" })];
  p.jobs = [
    {
      ...p.generation,
      id: "m",
      baseUrl: "local",
      state: "done",
      outputs: ["a.wav"],
    },
  ];
  assert.equal(productionRows(p)[0].work, undefined);
  assert.equal(deliveryFormat(p), "tracks");
  p.generation.seed++;
  assert.equal(productionRows(p)[0].work?.kind, "media");
  p.generation.seed--;
  p.files = [];
  assert.equal(productionRows(p)[0].work?.kind, "media");
});

test("合集过滤设定图和未完成项目，隔离失败，安全处理目录名和取消操作", async () => {
  const p = newProject("image", "../画册");
  p.files = [new File(["ref"], "cast.png", { type: "image/png" })];
  p.references = [
    { name: "小满", kind: "character", active: true, asset: 0, notes: "" },
  ];
  assert.equal(deliveryFormat(p), undefined);
  p.files.push(new File(["art"], "../panel.png", { type: "image/png" }));
  const empty = newProject("comic", "空白");
  const control = new AbortController();
  const options = {
    source: false,
    language: "zh-CN" as const,
    restart: "重来",
    signal: control.signal,
    progress: () => {},
  };
  const res = await deliveryBundle([empty, p], options);
  assert.equal(res.count, 1);
  assert.deepEqual(res.failed, ["空白"]);
  const zip = await JSZip.loadAsync(await res.blob!.arrayBuffer());
  const paths = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  assert.equal(paths.length, 1);
  assert.ok(!paths[0].includes(".."));
  assert.equal(await zip.file(paths[0])!.async("text"), "art");
  control.abort();
  await assert.rejects(deliveryBundle([p], options), { name: "AbortError" });
});
