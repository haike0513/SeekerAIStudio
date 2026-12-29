import { mergeProps, splitProps } from "@/lib/solid-compat";
import type { ComponentProps, ValidComponent } from "@solidjs/web";
import type { Accessor, VoidProps } from "solid-js";
import { createContext, createSignal, createTrackedEffect, onCleanup, useContext } from "solid-js";
import { createStore } from "solid-js";
import type { PolymorphicProps } from "@kobalte/core/polymorphic"
import EmblaCarousel, { type EmblaCarouselType, type EmblaOptionsType, type EmblaPluginType } from "embla-carousel"

import { cx } from "@/lib/cva"

import type { ButtonProps } from "./button"
import { Button } from "./button"

export interface CarouselOptionsProps {
  options?: Accessor<EmblaOptionsType>
  plugins?: Accessor<EmblaPluginType[]>
  orientation?: "horizontal" | "vertical"
  setAPI?: (api: EmblaCarouselType) => void
}

export type CarouselProps = ComponentProps<"div"> & CarouselOptionsProps

type CarouselContextProps = {
  ref: (element: HTMLDivElement) => void
  scrollPrev: () => void
  scrollNext: () => void
  canScrollPrev: Accessor<boolean>
  canScrollNext: Accessor<boolean>
} & CarouselOptionsProps

const CarouselContext = createContext<CarouselContextProps | null>(null)

const useCarousel = () => {
  const context = useContext(CarouselContext)

  if (!context) {
    throw new Error("useCarousel must be used within a <Carousel />")
  }

  return context
}

export const Carousel = (props: CarouselProps) => {
  const merge = mergeProps<CarouselProps[]>(
    {
      orientation: "horizontal",
    },
    props,
  )
  const [, rest] = splitProps(merge, [
    "orientation",
    "options",
    "setAPI",
    "plugins",
    "class",
    "children",
  ])

  const [viewport, ref] = createSignal<HTMLDivElement>()
  let instance: EmblaCarouselType | undefined
  const [store, setStore] = createStore({
    canScrollNext: false,
    canScrollPrev: false,
  })

  const onSelect = (api: EmblaCarouselType) => {
    setStore(draft => {
      draft.canScrollNext = api.canScrollNext()
      draft.canScrollPrev = api.canScrollPrev()
    })
  }

  const scrollPrev = () => instance?.scrollPrev()
  const scrollNext = () => instance?.scrollNext()

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      scrollPrev()
    } else if (event.key === "ArrowRight") {
      event.preventDefault()
      scrollNext()
    }
  }

  createTrackedEffect(() => {
    const element = viewport()
    if (!element) return
    const api = EmblaCarousel(element, {
      ...merge.options?.(),
      axis: merge.orientation === "horizontal" ? "x" : "y",
    }, merge.plugins?.() ?? [])
    instance = api
    api.on("select", onSelect).on("reInit", onSelect)
    onSelect(api)
    merge.setAPI?.(api)
    onCleanup(() => {
      api.destroy()
      instance = undefined
    })
  })

  const value: CarouselContextProps = {
    ref,
    canScrollPrev: () => store.canScrollPrev,
    get options() {
      return merge.options
    },
    canScrollNext: () => store.canScrollNext,
    get orientation() {
      return (
        merge.orientation ??
        (merge.options?.().axis === "y" ? "vertical" : "horizontal")
      )
    },
    get plugins() {
      return merge.plugins
    },
    scrollNext,
    scrollPrev,
    get setAPI() {
      return merge.setAPI
    },
  }

  return (
    <CarouselContext value={value}>
      <div
        onKeyDown={handleKeyDown}
        class={cx("relative", merge.class)}
        role="region"
        aria-roledescription="carousel"
        data-slot="carousel"
        {...rest}
      >
        {merge.children}
      </div>
    </CarouselContext>
  )
}

export type CarouselContentProps = ComponentProps<"div">

export const CarouselContent = (props: CarouselContentProps) => {
  const { ref, orientation } = useCarousel()
  const [, rest] = splitProps(props, ["class"])

  return (
    <div ref={ref} class="overflow-hidden" data-slot="carousel-content">
      <div
        class={cx(
          "flex",
          orientation === "horizontal" ? "-ml-4" : "-mt-4 flex-col",
          props.class,
        )}
        {...rest}
      />
    </div>
  )
}

export type CarouselItemProps = ComponentProps<"div">

export const CarouselItem = (props: CarouselItemProps) => {
  const { orientation } = useCarousel()
  const [, rest] = splitProps(props, ["class"])

  return (
    <div
      role="group"
      aria-roledescription="slide"
      data-slot="carousel-item"
      class={cx(
        "min-w-0 shrink-0 grow-0 basis-full",
        orientation === "horizontal" ? "pl-4" : "pt-4",
        props.class,
      )}
      {...rest}
    />
  )
}

export type CarouselNextProps = VoidProps<
  ButtonProps
>

export const CarouselNext = <T extends ValidComponent = "button">(
  props: PolymorphicProps<T, CarouselNextProps>,
) => {
  const { orientation, scrollNext, canScrollNext } = useCarousel()
  const merge = mergeProps<CarouselNextProps[]>(
    {
      variant: "outline",
      size: "icon",
    },
    props as CarouselNextProps,
  )
  const [, rest] = splitProps(merge, ["class", "variant", "size"])

  return (
    <Button
      data-slot="carousel-next"
      variant={merge.variant}
      size={merge.size}
      class={cx(
        "absolute size-8 rounded-full",
        orientation === "horizontal"
          ? "top-1/2 -right-12 -translate-y-1/2"
          : "-bottom-12 left-1/2 -translate-x-1/2 rotate-90",
        merge.class,
      )}
      disabled={!canScrollNext()}
      onClick={scrollNext}
      {...rest}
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
          d="M5 12h14m-7-7l7 7l-7 7"
        />
      </svg>
    </Button>
  )
}

export type CarouselPreviousProps =
  VoidProps<ButtonProps>

export const CarouselPrevious = <T extends ValidComponent = "button">(
  props: PolymorphicProps<T, CarouselPreviousProps>,
) => {
  const { orientation, scrollPrev, canScrollPrev } = useCarousel()
  const merge = mergeProps<CarouselPreviousProps[]>(
    {
      variant: "outline",
      size: "icon",
    },
    props as CarouselPreviousProps,
  )
  const [, rest] = splitProps(merge, ["class", "variant", "size"])

  return (
    <Button
      data-slot="carousel-previous"
      variant={merge.variant}
      size={merge.size}
      class={cx(
        "absolute size-8 rounded-full",
        orientation === "horizontal"
          ? "top-1/2 -left-12 -translate-y-1/2"
          : "-top-12 left-1/2 -translate-x-1/2 rotate-90",
        merge.class,
      )}
      disabled={!canScrollPrev()}
      onClick={scrollPrev}
      {...rest}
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
          d="m12 19l-7-7l7-7m7 7H5"
        />
      </svg>
    </Button>
  )
}

