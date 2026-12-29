import {
  pictureReferences,
  pictureRow,
  readPicturePlan,
  remapPictures,
  validPictures,
} from "../src/lib/picture-plan.ts";
import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { newProject, activeReferences } from "../src/lib/creative.ts";
import { episode, makeClip } from "../src/lib/timeline.ts";
import { scriptBoard } from "../src/lib/storyboard.ts";
import {
  copyResources,
  imageReferences,
  referencePrompt,
  remapCards,
} from "../src/lib/reference-assets.ts";
import {
  draftFor,
  validDraft,
  remapJob,
  mergeJob,
  type MediaJob,
} from "../src/lib/media-jobs.ts";
import { shotRows } from "../src/lib/motion.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

test("静态绘图按分镜匹配参考图，重排可复用，删除后阻止错用", () => {
  const p = setup(),
    ep = p.timeline!.episodes[0];
  const row = pictureRow("雨夜", "1", {
    kind: "episode",
    id: ep.id,
    shot: ep.board![0].id,
    original: "雨夜",
  });
  row.images = pictureReferences(p, row.target);
  assert.deepEqual(
    row.images.map((r) => r.asset),
    [0, 2],
  );
  const plan = { rows: [row], width: 768, height: 1024, assign: true };
  assert.deepEqual(readPicturePlan(plan), plan);
  assert.ok(validPictures(plan));
  assert.ok(!validPictures({ ...plan, rows: Array(9).fill(row) }));
  assert.ok(!validPictures({ ...plan, rows: [row, pictureRow("a", "2")] }));
  assert.ok(!validPictures(remapPictures(plan, p.files, p.files.slice(1))));
  assert.deepEqual(
    remapPictures(plan, p.files, p.files.slice().reverse()).rows[0].images?.map(
      (r) => r.asset,
    ),
    [3, 1],
  );
  assert.throws(() =>
    readPicturePlan({ ...plan, rows: [{ ...row, images: [{}] }] }),
  );
});

function setup() {
  const p = newProject("series", "归途");
  p.files = ["cast", "place", "style", "shot"].map(
    (name) => new File(["img"], name + ".png", { type: "image/png" }),
  );
  p.references = [
    {
      kind: "character",
      name: "小齐",
      notes: "蓝色围巾",
      active: true,
      asset: 0,
    },
    { kind: "place", name: "森林", notes: "松柏", active: true, asset: 1 },
    { kind: "style", name: "色调", notes: "低饱和", active: true, asset: 2 },
    { kind: "character", name: "阿四", notes: "白衣", active: false, asset: 1 },
  ];
  const ep = episode("第一集", "小齐抵达");
  ep.board = scriptBoard(p, ep.script);
  ep.clips = [{ ...makeClip(3, p.files[3], null), boardId: ep.board[0].id }];
  p.timeline = { active: ep.id, episodes: [ep] };
  return p;
}

test("分镜只使用出场角色、风格与原镜头，文本模型看不到文件字段", () => {
  const p = setup();
  const shot = shotRows(p, true)[0].shot;
  const images = imageReferences(p, shot);
  assert.deepEqual(
    images.map((r) => r.asset),
    [3, 0, 2],
  );
  assert.deepEqual(
    imageReferences(p, draftFor(p, "video", 1)).map((r) => r.asset),
    [0, 1, 2],
  );
  assert.doesNotMatch(JSON.stringify(activeReferences(p)), /asset|png|阿四/);
  assert.match(
    referencePrompt({ ...shot, images }),
    /<Picture 2> — character 小齐/,
  );
  assert.ok(validDraft({ ...shot, images }));
  assert.ok(!validDraft({ ...shot, images, lastFrame: 0 }));
  assert.ok(!validDraft({ ...shot, images: Array(10).fill(images[0]) }));
  assert.ok(!validDraft({ ...shot, images: [] }));
});

test("跨项目复制不影响原卡片，冲突改名，同批文件和关联图只存一份", () => {
  const from = setup(),
    to = newProject("comic", "漫画");
  to.files = [new File(["sound"], "a.wav", { type: "audio/wav" })];
  to.references = [
    { kind: "character", name: "小齐", notes: "其他人物", active: true },
  ];
  const copy = copyResources(to, from, [from.files[0]], [from.references[0]]);
  assert.equal(copy.references[1].name, "小齐 (2)");
  assert.equal(copy.references[1].asset, 1);
  assert.equal(copy.files.length, 2);
  copy.references[1].notes = "新外观";
  assert.equal(from.references[0].notes, "蓝色围巾");
  assert.equal(to.references.length, 1);
  assert.equal(to.files.length, 1);
});

test("重排同步修正卡片和任务，删除后不误用其他素材，暂停跟踪保留最新引用", () => {
  const p = setup();
  const row = shotRows(p, true)[0].shot;
  const shot = { ...row, images: imageReferences(p, row) };
  const job: MediaJob = {
    ...shot,
    shots: [shot],
    nodes: ["1"],
    state: "waiting",
    id: "job",
    baseUrl: "local",
  };
  const files = p.files.slice().reverse();
  const current = remapJob(job, p.files, files);
  assert.deepEqual(
    current.shots![0].images?.map((r) => r.asset),
    [0, 3, 1],
  );
  const paused = mergeJob(
    { ...p, files, jobs: [current] },
    { ...job, state: "paused" },
  );
  assert.deepEqual(paused.jobs![0].images, current.images);
  assert.deepEqual(paused.jobs![0].shots, current.shots);
  const removed = p.files.slice(1);
  assert.ok(!validDraft(remapJob(job, p.files, removed)));
  assert.equal(remapCards(p.references, p.files, removed)[0].asset, undefined);
  assert.equal(remapCards(p.references, p.files, removed)[2].asset, 1);
});

test("项目包恢复绑定与参考图快照，拒绝恶意越界卡片", async () => {
  const p = setup();
  const draft = draftFor(p, "video", 33);
  p.generation = { ...draft, images: imageReferences(p, draft) };
  const row = pictureRow("雨夜", "封面");
  row.images = pictureReferences(p, row.target);
  p.picturePlan = { rows: [row], width: 768, height: 1024, assign: false };
  const data = await archive(p, "demo");
  const copy = await restoreArchive(data);
  assert.deepEqual(copy.picturePlan, p.picturePlan);
  assert.deepEqual(copy.references, p.references);
  assert.deepEqual(copy.generation, p.generation);
  const zip = await JSZip.loadAsync(await data.arrayBuffer());
  const manifest = JSON.parse(await zip.file("project.json")!.async("text"));
  manifest.picturePlan.rows[0].images[0].asset = 4000;
  zip.file("project.json", JSON.stringify(manifest));
  await assert.rejects(
    restoreArchive(await zip.generateAsync({ type: "blob" })),
  );
  manifest.picturePlan = p.picturePlan;
  manifest.references[0].asset = 4000;
  zip.file("project.json", JSON.stringify(manifest));
  await assert.rejects(
    restoreArchive(await zip.generateAsync({ type: "blob" })),
  );
});
