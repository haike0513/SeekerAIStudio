import { createEffect, createSignal, Show } from "solid-js";

export default function AssetThumbnail(props: { file?: File }) {
  const [src, setSrc] = createSignal("");
  createEffect(
    () => props.file,
    (file) => {
      if (!file?.type.startsWith("image/")) {
        setSrc("");
        return;
      }
      const url = URL.createObjectURL(file);
      setSrc(url);
      return () => URL.revokeObjectURL(url);
    },
  );
  return (
    <Show when={src()}>
      <img
        class="size-14 shrink-0 rounded-md border bg-muted object-contain"
        alt=""
        src={src()}
        loading="lazy"
      />
    </Show>
  );
}
