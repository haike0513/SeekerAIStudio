import { splitProps } from "@/lib/solid-compat";
import type { ComponentProps, ValidComponent } from "@solidjs/web";
import { Dynamic } from "@solidjs/web"
import { Match, Switch, createContext, createSignal, useContext } from "solid-js";
import { Calendar as CalendarPrimitive } from "@kobalte/core/calendar"

import { cx } from "@/lib/cva"

import { buttonVariants } from "./button"

export type CalendarProps = ComponentProps<typeof CalendarPrimitive>

const YearNavigation = createContext<(offset: number) => void>()

export const Calendar = (props: CalendarProps) => {
  const value = props.value ?? props.defaultValue
  const selected = value instanceof Date ? value : Array.isArray(value) ? value[0] : value?.start
  const [focused, setFocused] = createSignal(props.defaultFocusedValue ?? selected ?? new Date())
  const focus = (date: Date) => {
    setFocused(date)
    props.onFocusChange?.(date)
  }
  const moveYear = (offset: number) => {
    const date = new Date(props.focusedValue ?? focused())
    const month = date.getMonth()
    date.setFullYear(date.getFullYear() + offset)
    // 闰日跳到平年时保留二月，避免顺延到三月。
    if (date.getMonth() !== month) date.setDate(0)
    if (props.minValue && date < props.minValue) return focus(props.minValue)
    if (props.maxValue && date > props.maxValue) return focus(props.maxValue)
    focus(date)
  }
  return (
    <YearNavigation value={moveYear}>
      <CalendarPrimitive data-slot="calendar" {...props}
        focusedValue={props.focusedValue ?? focused()} onFocusChange={focus} />
    </YearNavigation>
  )
}

export type CalendarNavProps<T extends ValidComponent = "button"> =
  ComponentProps<typeof CalendarPrimitive.PrevTrigger<T>> & {action: "prev-month" | "next-month" | "prev-year" | "next-year"}

export const CalendarNav = <T extends ValidComponent = "button">(
  props: CalendarNavProps<T>,
) => {
  const [local, rest] = splitProps(props as CalendarNavProps, ["action", "class", "onClick"])

  const moveYear = useContext(YearNavigation)
  const previous = () => props.action.startsWith("prev")
  const Trigger = () => props.action.endsWith("year")
    ? "button" as const
    : previous() ? CalendarPrimitive.PrevTrigger : CalendarPrimitive.NextTrigger
  return (
    <Dynamic component={Trigger()}
      data-slot="calendar-nav"
      type="button"
      onClick={(event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => {
        const handler = local.onClick
        if (typeof handler === "function") handler(event)
        else if (handler) handler[0](handler[1], event)
        if (!event.defaultPrevented && props.action.endsWith("year")) moveYear?.(previous() ? -1 : 1)
      }}
      class={buttonVariants({
        variant: "outline",
        class: [
          "size-7 bg-transparent p-0 opacity-50 hover:opacity-100",
          props.class,
        ],
      })}
      {...rest}
    >
      <Switch>
        <Match
          when={props.action === "prev-year" || props.action === "prev-month"}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="size-4"
            viewBox="0 0 24 24"
          >
            <path
              fill="none"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="m15 18l-6-6l6-6"
            />
          </svg>
        </Match>
        <Match
          when={props.action === "next-year" || props.action === "next-month"}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="size-4"
            viewBox="0 0 24 24"
          >
            <path
              fill="none"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="m9 18l6-6l-6-6"
            />
          </svg>
        </Match>
      </Switch>
    </Dynamic>
  )
}

export type CalendarLabelProps<T extends ValidComponent = "h2"> =
  ComponentProps<typeof CalendarPrimitive.Heading<T>>

export const CalendarLabel = <T extends ValidComponent = "h2">(
  props: CalendarLabelProps<T>,
) => {
  const [, rest] = splitProps(props as CalendarLabelProps, ["class"])

  return (
    <CalendarPrimitive.Heading
      data-slot="calendar-label"
      class={cx("text-sm font-medium", props.class)}
      {...rest}
    />
  )
}

export type CalendarTableProps<T extends ValidComponent = "table"> =
  ComponentProps<typeof CalendarPrimitive.Grid<T>>

export const CalendarTable = <T extends ValidComponent = "table">(
  props: CalendarTableProps<T>,
) => {
  return <CalendarPrimitive.Grid data-slot="calendar-table" {...props} />
}

export type CalendarHeadCellProps<T extends ValidComponent = "th"> =
  ComponentProps<typeof CalendarPrimitive.GridHeaderCell<T>>

export const CalendarHeadCell = <T extends ValidComponent = "th">(
  props: CalendarHeadCellProps<T>,
) => {
  const [, rest] = splitProps(props as CalendarHeadCellProps, ["class"])

  return (
    <CalendarPrimitive.GridHeaderCell
      data-slot="calendar-head-cell"
      class={cx(
        "text-muted-foreground w-8 rounded-md text-[0.8rem] font-normal",
        props.class,
      )}
      {...rest}
    />
  )
}

export type CalendarCellProps<T extends ValidComponent = "td"> = ComponentProps<
  typeof CalendarPrimitive.GridBodyCell<T>
>

export const CalendarCell = <T extends ValidComponent = "td">(
  props: CalendarCellProps<T>,
) => {
  const [, rest] = splitProps(props as CalendarCellProps, ["class"])

  return (
    <CalendarPrimitive.GridBodyCell
      data-slot="calendar-cell"
      class={cx(
        "has-[[data-in-range]]:bg-accent relative p-0 text-center text-sm focus-within:relative focus-within:z-20 has-[[data-disabled][data-selected]]:opacity-50 has-[[data-in-range]]:first:rounded-l-md has-[[data-in-range]]:last:rounded-r-md has-[[data-range-end]]:rounded-r-md has-[[data-range-start]]:rounded-l-md",
        props.class,
      )}
      {...rest}
    />
  )
}

export type CalendarCellTriggerProps<T extends ValidComponent = "button"> =
  ComponentProps<typeof CalendarPrimitive.GridBodyCellTrigger<T>>

export const CalendarCellTrigger = <T extends ValidComponent = "button">(
  props: CalendarCellTriggerProps<T>,
) => {
  const [, rest] = splitProps(props as CalendarCellTriggerProps, ["class"])

  return (
    <CalendarPrimitive.GridBodyCellTrigger
      data-slot="calendar-cell-trigger"
      class={buttonVariants({
        variant: "ghost",
        class: [
          "size-8 p-0 font-normal aria-selected:opacity-100",
          "data-[today]:bg-accent data-[today]:text-accent-foreground dark:data-[today]:focus-visible:ring-secondary",
          "aria-selected:not-[[data-in-range]]:bg-primary aria-selected:not-[[data-in-range]]:text-primary-foreground aria-selected:not-[[data-in-range]]:hover:bg-primary aria-selected:not-[[data-in-range]]:hover:text-primary-foreground",
          "data-[range-start]:aria-selected:bg-primary data-[range-start]:aria-selected:text-primary-foreground data-[range-start]:aria-selected:hover:bg-primary! data-[range-start]:aria-selected:hover:text-primary-foreground!",
          "data-[range-end]:aria-selected:bg-primary data-[range-end]:aria-selected:text-primary-foreground data-[range-end]:aria-selected:hover:bg-primary! data-[range-end]:aria-selected:hover:text-primary-foreground!",
          props.class,
        ],
      })}
      {...rest}
    />
  )
}

