"use client"

import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"
import { flushSync } from "react-dom"

import { WINDOW_MARGIN } from "@/components/ui/surface"
import { cn } from "@/lib/utils"

/**
 * A menu that closes gives the focus back to its button, which `:focus-visible` cannot tell from
 * someone arriving with the keyboard.
 */
let steppedHere = true
/** Whether the hint on screen answers the keyboard, not a pointer. */
let shownByFocus = false
const watchSteps = () => {
  const onKey = ({ key }: KeyboardEvent) => {
    steppedHere = !["Enter", " ", "Escape"].includes(key)
  }
  const onPointer = () => {
    steppedHere = false
  }
  window.addEventListener("keydown", onKey, true)
  window.addEventListener("pointerdown", onPointer, true)
  return () => {
    window.removeEventListener("keydown", onKey, true)
    window.removeEventListener("pointerdown", onPointer, true)
  }
}

const ProvidedContext = React.createContext(false)

function TooltipProvider({
  delayDuration = 500,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  React.useEffect(watchSteps, [])
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    >
      <ProvidedContext value={true}>{children}</ProvidedContext>
    </TooltipPrimitive.Provider>
  )
}

const CloseContext = React.createContext(() => {})

function Tooltip({
  open,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  const [hovered, setHovered] = React.useState(false)
  function change(next: boolean) {
    setHovered(next)
    onOpenChange?.(next)
  }
  const tooltip = (
    <CloseContext value={() => change(false)}>
      <TooltipPrimitive.Root
        data-slot="tooltip"
        open={open ?? hovered}
        onOpenChange={change}
        {...props}
      />
    </CloseContext>
  )
  return React.use(ProvidedContext) ? tooltip : <TooltipProvider>{tooltip}</TooltipProvider>
}

/** Of nested triggers only the innermost answers, and never for a menu drawn elsewhere. */
const isOwn = ({ target, currentTarget }: React.SyntheticEvent) =>
  (target as Element).closest("[data-tooltip-trigger]") === currentTarget

function TooltipTrigger({
  onFocus,
  onPointerMove,
  onPointerDownCapture,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  const close = React.use(CloseContext)
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      data-tooltip-trigger=""
      onFocus={(event) => {
        onFocus?.(event)
        if (!steppedHere || !isOwn(event)) event.preventDefault()
        else shownByFocus = true
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event)
        if (!isOwn(event)) event.preventDefault()
        else shownByFocus = false
      }}
      // Radix closes on the press too, but not when the button opens a menu and prevents it.
      onPointerDownCapture={(event) => {
        onPointerDownCapture?.(event)
        close()
      }}
      {...props}
    />
  )
}

/**
 * Someone who arrived with the keyboard dismisses the hint first (WCAG 1.4.13). For a pointer that
 * merely rests on a button, Escape is for the dialog below, and Radix gives it only to the top layer.
 */
function passEscape(event: KeyboardEvent, hint: HTMLElement | null, close: () => void) {
  if (shownByFocus) return
  event.preventDefault()
  event.stopImmediatePropagation()
  const { target } = event
  flushSync(close)
  hint?.dispatchEvent(new AnimationEvent("animationend", { animationName: "leaving" }))
  setTimeout(() =>
    target?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  )
}

function TooltipContent({
  className,
  sideOffset = 6,
  collisionPadding = WINDOW_MARGIN,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  const close = React.use(CloseContext)
  const hint = React.useRef<HTMLDivElement>(null)
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={hint}
        data-slot="tooltip-content"
        onEscapeKeyDown={(event) => passEscape(event, hint.current, close)}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          "z-overlay w-fit max-w-72 rounded-mark bg-foreground px-2 py-1 type-label text-pretty text-background",
          className
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

const isCut = (node: HTMLElement) =>
  [node, ...node.querySelectorAll("*")].some(
    (part) => part.scrollWidth > part.clientWidth + 1 && !part.closest(".sr-only"),
  )

/**
 * The hint of one control or text. `whenCut` shows it only while the text does not fit; a function
 * reads the element at the moment it is pointed at.
 */
function HoverHint({
  text,
  whenCut = false,
  side,
  children,
}: {
  text: string | null | undefined | ((node: HTMLElement) => string | null | undefined)
  whenCut?: boolean
  side?: React.ComponentProps<typeof TooltipContent>["side"]
  children: React.ReactElement<Record<string, unknown>>
}) {
  const node = React.useRef<HTMLButtonElement>(null)
  const [open, setOpen] = React.useState(false)
  const [read, setRead] = React.useState<string | null>()
  const { props } = children
  // What repeats the name of the control, or a text on the page, would be announced twice.
  const adds = typeof text === "string" && !whenCut && text !== props["aria-label"]

  function onOpenChange(next: boolean) {
    if (!next || !node.current) return setOpen(false)
    const said = typeof text === "function" ? text(node.current) : text
    if (!said || (whenCut && !isCut(node.current))) return
    setRead(said)
    setOpen(true)
  }

  return (
    <Tooltip open={open} onOpenChange={onOpenChange}>
      <TooltipTrigger asChild ref={node}>
        {React.cloneElement(children, {
          "data-state": props["data-state"],
          ...(!adds && { "aria-describedby": props["aria-describedby"] }),
        })}
      </TooltipTrigger>
      <TooltipContent side={side}>{typeof text === "function" ? read : (text ?? read)}</TooltipContent>
    </Tooltip>
  )
}

/** Inside, a button that lost its label for lack of room says it as a hint. */
const CompactLabels = React.createContext(false)

export { CompactLabels, HoverHint, Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
