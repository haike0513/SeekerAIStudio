import type { Component } from "solid-js";
import * as SwitchPrimitive from "@kobalte/core/switch";
import { splitProps } from "@/lib/solid-compat";
import { cn } from "@/lib/utils";

export interface SwitchProps {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  class?: string;
  id?: string;
  name?: string;
}

export const SeekerSwitch: Component<SwitchProps> = (props) => {
  const [local, others] = splitProps(props, ["class", "onCheckedChange"]);

  return (
    <SwitchPrimitive.Root
      checked={others.checked}
      defaultChecked={others.defaultChecked}
      onChange={local.onCheckedChange}
      disabled={others.disabled}
      name={others.name}
      class={cn("inline-flex items-center", local.class)}
    >
      <SwitchPrimitive.Input id={others.id} />
      <SwitchPrimitive.Control class="peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[checked]:bg-primary">
        <SwitchPrimitive.Thumb class="pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform translate-x-0 data-[checked]:translate-x-5" />
      </SwitchPrimitive.Control>
    </SwitchPrimitive.Root>
  );
};
