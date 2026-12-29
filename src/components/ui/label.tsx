import type { JSX } from "@solidjs/web";
import { splitProps } from "@/lib/solid-compat";
import { type Component } from "solid-js";
import { cn } from "@/lib/utils";

export interface LabelProps extends JSX.LabelHTMLAttributes<HTMLLabelElement> {}

const Label: Component<LabelProps> = (props) => {
  const [, rest] = splitProps(props, ["class"]);
  return (
    <label
      class={cn(
        "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
        props.class
      )}
      {...rest}
    />
  );
};

export { Label };

