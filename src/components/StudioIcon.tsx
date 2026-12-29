import { cn } from "@/lib/utils";

export default function StudioIcon(props: { class?: string }) {
  return (
    <img
      src="/icon.png"
      alt=""
      draggable={false}
      class={cn("size-8 shrink-0 select-none", props.class)}
    />
  );
}
