import test from "node:test";
import assert from "node:assert/strict";
import {
  activeReferences,
  newProject,
  visualPrompt,
} from "../src/lib/creative.ts";
import { draftFor } from "../src/lib/media-jobs.ts";
import { archive } from "../src/lib/project-export.ts";
import { restoreArchive } from "../src/lib/project-import.ts";
import JSZip from "jszip";

test("改编项目独立保留设定，视频只引用已勾选的描述", () => {
  const book = newProject("novel", "海岸");
  book.references = [
    { kind: "character", name: "江岚", notes: "蓝色外套", active: true },
    { kind: "place", name: "码头", notes: "浓雾", active: false },
    { kind: "style", name: "插画", notes: " ", active: true },
  ];
  const film = newProject("film", "短片", book);
  film.references![0].name = "小岚";
  film.drafts[3] = "走向海边";
  assert.equal(activeReferences(book)[0].name, "江岚");
  assert.equal(visualPrompt(film, ""), "");
  assert.equal(
    draftFor(film, "video", 1).prompt,
    "走向海边\n\n小岚 — 蓝色外套",
  );
  assert.equal(draftFor(film, "music", 1).prompt, "");
});

test("项目包恢复设定和勾选状态，拒绝未知类别", async () => {
  const p = newProject("comic", "星海");
  p.references = [
    { kind: "style", name: "远景", notes: "水彩", active: false },
  ];
  const data = await archive(p, "重来");
  assert.deepEqual((await restoreArchive(data)).references, p.references);
  const zip = await JSZip.loadAsync(await data.arrayBuffer());
  const manifest = JSON.parse(await zip.file("project.json")!.async("string"));
  manifest.references[0].kind = "unknown";
  zip.file("project.json", JSON.stringify(manifest));
  await assert.rejects(
    restoreArchive(await zip.generateAsync({ type: "blob" })),
  );
});
