import test from "node:test";
import assert from "node:assert/strict";
import { flush } from "solid-js";
import { useAudioStore } from "../src/features/audio/stores/audioStore.ts";

test("原音频编辑器连续添加的片段只写入目标轨道", () => {
  const editor = useAudioStore();
  editor.addTrack("sfx");
  flush();
  const track = editor.state.tracks.at(-1)!;
  const clip = { startTime: 0, duration: 1, sourceUrl: "wave.wav", label: "浪" };
  editor.addClip(track.id, clip);
  editor.addClip(track.id, { ...clip, startTime: 1 });
  editor.addClip("missing", clip);
  flush();
  assert.equal(track.clips.length, 2);
  assert.notEqual(track.clips[0].id, track.clips[1].id);
  assert.equal(track.clips[1].trackId, track.id);
});

test("原漫画编辑器保留分格提示词、插画与素材历史", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null, setItem: () => {} },
  });
  try {
    const { useComicStore } = await import("../src/features/comic/stores/comicStore.ts");
    const editor = useComicStore();
    const page = editor.activePage()!;
    const panel = page.panels[0];
    editor.updatePagePrompt("海岸");
    editor.updatePanelPrompt(panel.id, "日落");
    editor.setPanelStatus(panel.id, "generating");
    flush();
    assert.equal(panel.status, "generating");
    editor.setPanelImage(panel.id, "sun.png");
    editor.addGeneratedImage({ url: "sun.png" }, "日落");
    flush();
    assert.equal(page.prompt, "海岸");
    assert.equal(panel.prompt, "日落");
    assert.equal(panel.status, "done");
    assert.equal(editor.state.generatedImages[0].url, panel.imageUrl);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
