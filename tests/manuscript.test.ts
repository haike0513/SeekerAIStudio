import test from "node:test";
import assert from "node:assert/strict";
import { bookEdition, newProject } from "../src/lib/creative.ts";
import {
  manuscript,
  manuscriptText,
  chapterBody,
  chapterContext,
  outlineHeadings,
  publication,
  readPublication,
  remapPublication,
  readManuscript,
  coverFile,
  plates,
  remapPictures,
} from "../src/lib/manuscript.ts";
import { archive, book } from "../src/lib/project-export.ts";
import JSZip from "jszip";

test("EPUB 的封面、扉页、目录和插图使用书籍语言和相对路径", async () => {
  const p = newProject("ebook", "夜 & 风");
  p.author = "作家";
  p.publication = {
    ...publication("ja-JP"),
    style: "modern",
    subtitle: "<夜>",
    cover: 0,
  };
  const image = new File(["art"], "image.png", { type: "image/png" });
  p.files = [image];
  p.drafts[3] =
    "# 出发\n**清晨**\n## 海边\n![潮汐 & 风](assets/1.png)\n\n# 回家\n<script>test</script>";
  const epub = await book(p, "zh-CN");
  assert.equal(epub.type, "application/epub+zip");
  const zip = await JSZip.loadAsync(await epub.arrayBuffer());
  assert.equal(Object.keys(zip.files)[0], "mimetype");
  assert.equal(
    await zip.file("mimetype")!.async("string"),
    "application/epub+zip",
  );
  const read = (path: string) => zip.file("OEBPS/" + path)!.async("string");
  assert.match(await read("nav.xhtml"), /目次/);
  assert.match(await read("title.xhtml"), /&lt;夜&gt;/);
  assert.match(await read("content.opf"), /ja-JP/);
  assert.match(await read("content.opf"), /properties="cover-image"/);
  assert.match(
    await read("chapter-1.xhtml"),
    /<p><strong>清晨<\/strong><\/p>\s*<h2>海边<\/h2>/,
  );
  assert.match(
    await read("chapter-1.xhtml"),
    /<figcaption>潮汐 &amp; 风<\/figcaption>/,
  );
  assert.doesNotMatch(await read("chapter-2.xhtml"), /<script>/);
  assert.equal(await read("assets/1.png"), "art");
  assert.equal(await read("cover.png"), "art");
  assert.match(await read("style.css"), /system-ui/);
  for (const file of [
    "nav.xhtml",
    "content.opf",
    "chapter-1.xhtml",
    "title.xhtml",
    "toc.ncx",
  ]) {
    for (const match of (await read(file)).matchAll(/(?:src|href)="([^"]+)"/g))
      assert.ok(zip.file("OEBPS/" + match[1]));
  }
});
import { restoreArchive } from "../src/lib/project-import.ts";

test("插图只识别本地图片，跟随素材重排，移除后保留图注", () => {
  const p = newProject("novel", "晨光");
  const art = new File(["a"], "风景.png", { type: "image/png" });
  const music = new File(["b"], "音乐.wav", { type: "audio/wav" });
  p.files = [art, music];
  p.drafts[3] =
    "# 一\n![清晨](assets/1.png)\n![音频](assets/2.png)\n![外链](https://example.org/image.jpg)\n![其他](../assets/1.png)";
  assert.deepEqual([...plates(p).keys()], ["assets/1.png"]);
  const moved = remapPictures(p, [music, art]);
  assert.ok(moved.includes("\\![音频]"));
  assert.match(moved, /清晨\]\(assets\/2.png\)/);
  assert.match(remapPictures(p, [music]), /^# 一\n清晨\n/);
});

test("章节编辑保留空章、尾部回车、序言和小节", () => {
  const list = manuscript(
    "序言\r\n# 开端\r\n# 转折\r\n## 一\r\n潮声\r\n",
    "书名",
  );
  assert.deepEqual(list, [
    { title: "书名", content: "序言" },
    { title: "开端", content: "" },
    { title: "转折", content: "## 一\n潮声\n" },
  ]);
  list[0].content += "\n\n";
  assert.deepEqual(manuscript(manuscriptText(list), "书名"), list);
  assert.equal(chapterBody("段落\n# 意外分章"), "段落\n## 意外分章");
  assert.deepEqual(outlineHeadings("说明\n# 一\n描述\n## 小节\n# 二"), [
    "一",
    "二",
  ]);
});

test("修订选段只带相邻正文片段，续写不包含后续章节正文", () => {
  const novel = newProject("novel", "灯塔");
  const list = manuscript(
    "# 一\n" + "旧".repeat(2200) + "\n# 二\n晨光穿过玻璃\n# 三\n保密内容",
    "书名",
  );
  const excerpt = chapterContext(novel, list, 1, 2, 4);
  assert.equal(excerpt.previousEnding?.length, 1200);
  assert.equal(excerpt.before, "晨光");
  assert.equal(excerpt.passage, "穿过");
  assert.equal(excerpt.after, "玻璃");
  assert.equal(excerpt.followingTitle, "三");
  assert.ok(!JSON.stringify(excerpt).includes("保密内容"));
});

test("导入 UTF-8 书稿，拦截二进制、错误编码和空白", async () => {
  assert.equal(
    await readManuscript(new File(["\ufeff# 一\r\n正文"], "1.MD")),
    "# 一\n正文",
  );
  for (const file of [
    new File(["\0"], "a.txt"),
    new File(["abcd"], "a.zip"),
    new File([new Uint8Array([255])], "a.md"),
    new File(["\n"], "a.txt"),
  ])
    await assert.rejects(readManuscript(file));
});

test("手选封面随素材移动，移除后不误用其他图片，拒绝非法出版配置", () => {
  const p = newProject("ebook", "书");
  const a = new File(["a"], "a.png", { type: "image/png" });
  const b = new File(["b"], "b.jpg", { type: "image/jpeg" });
  p.files = [a, b];
  p.publication = { ...publication("ja-JP"), cover: 1 };
  assert.equal(coverFile(p), b);
  p.publication = remapPublication(p.publication, p.files, [b, a]);
  p.files = [b, a];
  assert.equal(coverFile(p), b);
  p.publication = remapPublication(p.publication, p.files, [a]);
  p.files = [a];
  assert.equal(coverFile(p), undefined);
  for (const invalid of [
    { cover: 7 },
    { cover: -1 },
    { language: "bad" },
    { style: "<style>" },
  ])
    assert.throws(() => readPublication({ ...p.publication, ...invalid }, p));
});

test("小说出版副本和书稿项目包保留各步、作者、排版和封面设置", async () => {
  const source = newProject("novel", "星海");
  source.author = "人";
  source.drafts = ["创意", "背景", "大纲", "# 正文\n开篇"];
  source.publication = {
    ...publication("en-US"),
    description: "介绍",
    subtitle: "I",
    cover: null,
    style: "compact",
  };
  const copy = bookEdition(source);
  assert.equal(copy.kind, "ebook");
  assert.notEqual(copy.id, source.id);
  assert.equal(copy.author, source.author);
  const restored = await restoreArchive(await archive(copy, ""));
  assert.deepEqual(restored.publication, source.publication);
  assert.deepEqual(restored.drafts, source.drafts);
  copy.drafts[3] = "修改";
  copy.publication!.subtitle = "II";
  assert.equal(source.publication.subtitle, "I");
  assert.match(source.drafts[3], /开篇/);
});
