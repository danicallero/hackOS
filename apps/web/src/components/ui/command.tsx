"use client"

import * as React from "react"
import { Command as CommandPrimitive, defaultFilter, useCommandState } from "cmdk"
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";

import { useLocale } from "@/lib/i18n"
import { listSearch, optionRow } from "@/components/ui/option-row"
import { cn } from "@/lib/utils"
import { normalizeSearchText } from "@/lib/search-text"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const accentInsensitiveFilter: NonNullable<React.ComponentProps<typeof CommandPrimitive>["filter"]> = (
  value, search, keywords,
) => defaultFilter(
  normalizeSearchText(value),
  normalizeSearchText(search),
  keywords?.map(normalizeSearchText),
)

interface OpeningOption {
  /** Id of the row the list opened on, while it is still the highlighted one. */
  openedOn: string | undefined
  setOpenedOn: (id: string | undefined) => void
}

const OpeningOptionContext = React.createContext<OpeningOption>({
  openedOn: undefined,
  setOpenedOn: () => {},
})

function Command({
  className,
  label,
  filter = accentInsensitiveFilter,
  current,
  ...props
}: Omit<React.ComponentProps<typeof CommandPrimitive>, "value" | "defaultValue" | "onValueChange"> & {
  /** `value` of the option to open on. If it is not listed, nothing is highlighted. */
  current?: string | null
}) {
  const { t } = useLocale()
  const [openedOn, setOpenedOn] = React.useState<string>()
  const opening = React.useMemo(() => ({ openedOn, setOpenedOn }), [openedOn])
  return (
    <OpeningOptionContext.Provider value={opening}>
    <CommandPrimitive
      defaultValue={current?.trim() || undefined}
      label={label ?? t("genericSearchPlaceholder")}
      filter={filter}
      data-slot="command"
      className={cn(
        "flex h-full w-full flex-col overflow-hidden rounded-control bg-popover text-foreground",
        className
      )}
      {...props}
    />
    </OpeningOptionContext.Provider>
  )
}

function CommandDialog({
  title,
  description,
  children,
  className,
  showCloseButton = true,
  filter,
  ...props
}: React.ComponentProps<typeof Dialog> & {
  filter?: React.ComponentProps<typeof CommandPrimitive>["filter"]
  title: string
  description: string
  className?: string
  showCloseButton?: boolean
}) {
  return (
    <Dialog {...props}>
      <DialogContent
        instant
        className={cn("overflow-hidden p-0", className)}
        showCloseButton={showCloseButton}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Command filter={filter} className="**:data-[slot=command-input-wrapper]:h-control-lg **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground **:[[cmdk-group]]:px-2 [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 **:[[cmdk-input]]:h-control-lg **:[[cmdk-item]]:px-2 **:[[cmdk-item]]:py-2 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
          {children}
        </Command>
      </DialogContent>
    </Dialog>
  )
}

function CommandInput({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
  const { openedOn } = React.useContext(OpeningOptionContext)
  return (
    <div
      data-slot="command-input-wrapper"
      className={listSearch}
    >
      <MagnifyingGlassIcon aria-hidden="true" className="size-4 shrink-0 opacity-50" />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          "flex h-full w-full rounded-control bg-transparent py-0 text-sm outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
        asChild
      >
        <input {...(openedOn && { "aria-activedescendant": openedOn })} />
      </CommandPrimitive.Input>
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof CommandPrimitive.List>) {
  const ref = React.useRef<HTMLDivElement>(null)
  const search = useCommandState((state) => state.search)
  const highlighted = useCommandState((state) => state.value)
  // cmdk loses the highlight when server results replace several rows at once. Its state cannot be
  // set from outside, so this presses its own key for the first option.
  React.useEffect(() => {
    if (!search || !ref.current) return
    const options = [...ref.current.querySelectorAll<HTMLElement>("[cmdk-item]")]
    if (options.length === 0 || options.some((option) => option.dataset.value === highlighted)) return
    ref.current.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }))
  })
  return (
    <CommandPrimitive.List
      ref={ref}
      data-slot="command-list"
      className={cn(
        "max-h-75 scroll-py-1 overflow-x-hidden overflow-y-auto",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className="py-6 text-center text-sm"
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden p-1 text-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandItem({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof CommandPrimitive.Item>) {
  const ref = React.useRef<HTMLDivElement>(null)
  const { setOpenedOn } = React.useContext(OpeningOptionContext)
  // cmdk neither announces nor reveals an option highlighted through `defaultValue`.
  const opensHere = useCommandState(
    (state) =>
      state.selectedItemId === undefined &&
      Boolean(state.value) &&
      state.value === props.value?.trim(),
  )
  React.useEffect(() => {
    if (!opensHere) return
    ref.current?.scrollIntoView({ block: "nearest" })
    setOpenedOn(ref.current?.id)
    return () => setOpenedOn(undefined)
  }, [opensHere, setOpenedOn])
  return (
    <CommandPrimitive.Item
      ref={ref}
      data-slot="command-item"
      className={cn(
        optionRow,
        "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-foreground [&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
}
