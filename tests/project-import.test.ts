import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { newProject } from "../src/lib/creative.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";

test("项目包恢复副本，不携带任务和服务地址", async () => {
  const p = newProject("music", "声景");
  p.drafts[2] = "第二段";
  p.generation = {
    kind: "music",
    prompt: "声景",
    lyrics: "",
    seed: 5,
    seconds: 10,
  };
  p.jobs = [
    {
      ...p.generation,
      id: "job",
      baseUrl: "http://localhost:8188",
      state: "waiting",
    },
  ];
  const data = await archive(p, "restart");
  const zip = await JSZip.loadAsync(await data.arrayBuffer());
  assert.doesNotMatch(
    await zip.file("project.json")!.async("string"),
    /localhost/,
  );
  const next = await restoreArchive(data);
  assert.notEqual(p.id, next.id);
  assert.deepEqual(next.drafts, p.drafts);
  assert.deepEqual(next.generation, p.generation);
  assert.equal(next.jobs, undefined);
});

test("兼容旧版项目包并拒绝目录越界、缺失文件和异常文稿", async () => {
  const zip = new JSZip();
  const p = newProject("comic", "第一话");
  const asset = { path: "assets/1.png", name: "插图.png", tag: "img" };
  const write = (assetValue: unknown, drafts: unknown = p.drafts) => {
    zip.file(
      "project.json",
      JSON.stringify({
        ...p,
        drafts,
        assets: [assetValue],
        jobs: [{ state: "waiting" }],
      }),
    );
    return zip.generateAsync({ type: "blob" });
  };
  await assert.rejects(restoreArchive(await write(asset)));
  zip.file("assets/1.png", "bytes");
  const copy = await restoreArchive(await write(asset));
  assert.equal(copy.files[0].name, "插图.png");
  assert.equal(await copy.files[0].text(), "bytes");
  assert.equal(copy.jobs, undefined);
  await assert.rejects(
    restoreArchive(await write({ ...asset, name: "../image.png" })),
  );
  await assert.rejects(
    restoreArchive(await write({ ...asset, path: "assets/../../index.html" })),
  );
  await assert.rejects(restoreArchive(await write(asset, ["bad"])));
});
test("项目包保留图生视频的首尾帧和分镜定位，不保存图片编码", async () => {
  const p = newProject("film", "海边");
  p.files = [new File(["img"], "a.png", { type: "image/png" })];
  p.generation = {
    kind: "video",
    prompt: "推镜",
    lyrics: "",
    seconds: 5,
    seed: 2,
    firstFrame: 0,
    lastFrame: 0,
    episodeId: "ep",
    replaceClipId: "still",
  };
  const restored = await restoreArchive(await archive(p, "demo"));
  assert.deepEqual(restored.generation, p.generation);
});
