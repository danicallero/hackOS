import type { ActivityKindSymbolName } from "@hackos/shared/activity-kinds";
import {
  SymbolView as ExpoSymbolView,
  type SymbolViewProps as ExpoSymbolViewProps,
} from "expo-symbols";
import { Platform, View } from "react-native";
import { colors } from "@/theme/colors";

export type SymbolViewProps = ExpoSymbolViewProps;

/**
 * `expo-symbols` only resolves a bare SF Symbol string on iOS/macOS. On
 * Android (and web) `name` must be `{ android: <material-symbol-name> }` or
 * the symbol silently renders nothing — every icon in the app would be
 * blank on Android otherwise. This maps every SF Symbol name this app
 * passes as a plain string to its closest Google Material Symbols name.
 *
 * The `satisfies` intersection makes the schedule-kind symbols mandatory: add
 * a category to @hackos/shared/activity-kinds with a new SF Symbol and this
 * file fails to compile until the Android alias exists.
 */
const ANDROID_SYMBOL_NAMES = {
  "wave.3.right": "nfc",
  "arrow.uturn.backward": "undo",
  "calendar.badge.checkmark": "event_available",
  camera: "photo_camera",
  "chart.bar": "bar_chart",
  circle: "radio_button_unchecked",
  "circle.fill": "circle",
  "figure.walk": "directions_walk",
  location: "location_on",
  "mappin.and.ellipse": "location_on",
  "minus.circle.fill": "remove_circle",
  "person.crop.circle.badge.questionmark": "contact_support",
  "play.circle": "play_circle",
  tag: "sell",
  viewfinder: "center_focus_weak",
  "arrow.clockwise": "refresh",
  "arrow.down": "arrow_downward",
  "arrow.up": "arrow_upward",
  "arrow.down.circle": "arrow_circle_down",
  "arrow.left.to.line": "first_page",
  "arrow.right.to.line": "last_page",
  "arrow.trianglehead.2.clockwise.rotate.90": "sync",
  "arrow.triangle.2.circlepath": "sync",
  "arrow.up.right": "open_in_new",
  bell: "notifications_none",
  "bell.badge": "notifications_none",
  "bell.badge.fill": "notifications",
  "bell.fill": "notifications",
  "bell.slash": "notifications_off",
  briefcase: "work",
  "list.clipboard": "assignment",
  graduationcap: "school",
  terminal: "terminal",
  calendar: "calendar_month",
  "calendar.badge.clock": "event_upcoming",
  "calendar.badge.exclamationmark": "event_busy",
  "calendar.badge.plus": "event",
  "chart.bar.xaxis": "bar_chart",
  "camera.fill": "camera_alt",
  "character.book.closed": "translate",
  translate: "translate",
  "keyboard.chevron.compact.down": "keyboard_hide",
  checkmark: "check",
  "checkmark.circle.fill": "check_circle",
  "checkmark.seal": "verified",
  "checkmark.seal.fill": "verified",
  "chevron.down": "expand_more",
  "chevron.backward": "chevron_left",
  "chevron.left": "chevron_left",
  "chevron.left.slash.chevron.right": "code",
  "chevron.right": "chevron_right",
  "chevron.up": "expand_less",
  "chevron.up.chevron.down": "unfold_more",
  clock: "schedule",
  "clock.arrow.circlepath": "history",
  "clock.badge.exclamationmark": "alarm",
  "clock.badge.exclamationmark.fill": "alarm",
  "clock.badge.questionmark": "more_time",
  "clock.fill": "schedule",
  doc: "description",
  "books.vertical": "library_books",
  "doc.text": "article",
  "hand.raised": "back_hand",
  gearshape: "settings",
  "door.left.hand.closed": "door_front",
  "door.left.hand.open": "meeting_room",
  envelope: "mail",
  "envelope.badge": "mark_email_unread",
  "envelope.badge.fill": "mark_email_unread",
  ellipsis: "more_horiz",
  eye: "visibility",
  "eye.fill": "visibility",
  "eye.slash": "visibility_off",
  "exclamationmark.arrow.circlepath": "sync_problem",
  "exclamationmark.circle.fill": "error",
  lifepreserver: "support",
  "lifepreserver.fill": "support",
  "wifi.slash": "wifi_off",
  "exclamationmark.triangle": "warning",
  "exclamationmark.triangle.fill": "warning",
  "figure.run": "directions_run",
  flag: "flag",
  "flashlight.off.fill": "flashlight_off",
  "flashlight.on.fill": "flashlight_on",
  "fork.knife": "restaurant",
  globe: "public",
  "arrow.up.right.square": "open_in_new",
  hammer: "construction",
  "hammer.fill": "construction",
  hourglass: "hourglass_empty",
  "internaldrive.fill": "save",
  "key.card": "key",
  "key.card.fill": "key",
  "key.fill": "vpn_key",
  keyboard: "keyboard",
  "line.3.horizontal": "drag_handle",
  "line.3.horizontal.decrease": "filter_list",
  lanyardcard: "badge",
  link: "link",
  "list.bullet": "list",
  "list.bullet.rectangle": "list_alt",
  "list.bullet.rectangle.fill": "list_alt",
  lock: "lock",
  "lock.fill": "lock",
  magnifyingglass: "search",
  gamecontroller: "sports_esports",
  "lock.rotation": "sync_lock",
  mappin: "location_on",
  "megaphone.fill": "campaign",
  mic: "mic",
  "wrench.and.screwdriver": "construction",
  "note.text": "description",
  "number.circle": "pin",
  "party.popper": "celebration",
  pencil: "edit",
  person: "person",
  "person.2": "group",
  "person.3.sequence": "groups",
  "person.2.fill": "groups",
  "person.2.crop.square.stack": "contacts",
  "person.2.crop.square.stack.fill": "contacts",
  "person.badge.key.fill": "badge",
  "person.crop.badge.magnifyingglass": "person_search",
  "person.crop.circle": "account_circle",
  "paperplane.fill": "send",
  "slash.circle": "block",
  "person.badge.plus": "person_add",
  "person.crop.circle.fill": "account_circle",
  "person.crop.circle.badge.checkmark": "how_to_reg",
  "person.crop.circle.badge.xmark": "person_remove",
  "flag.slash": "flag",
  "person.fill": "person",
  "person.line.dotted.person.fill": "supervisor_account",
  "person.text.rectangle": "contact_page",
  phone: "phone",
  "play.rectangle": "play_circle",
  plus: "add",
  "plus.circle": "add_circle_outline",
  "plus.circle.fill": "add_circle",
  qrcode: "qr_code",
  "questionmark.circle": "help_outline",
  "qrcode.viewfinder": "qr_code_scanner",
  "rectangle.3.group": "dashboard",
  "rectangle.3.group.fill": "dashboard",
  "rectangle.portrait.and.arrow.right": "logout",
  sparkles: "auto_awesome",
  "square.and.arrow.up": "ios_share",
  star: "star_border",
  "star.fill": "star",
  "ticket.fill": "confirmation_number",
  trash: "delete",
  tv: "tv",
  "trash.fill": "delete",
  tray: "inbox",
  trophy: "emoji_events",
  tshirt: "checkroom",
  "wrench.and.screwdriver.fill": "construction",
  "wallet.pass": "account_balance_wallet",
  "wallet.pass.fill": "account_balance_wallet",
  xmark: "close",
  "xmark.circle.fill": "cancel",
  "arrow.up.arrow.down": "swap_vert",
  "building.2": "business",
  "doc.fill": "description",
  photo: "image",
  "list.number": "format_list_numbered",
  "checkmark.circle": "check_circle",
  "xmark.circle": "cancel",
  "pause.circle": "pause_circle",
  "square.grid.2x2": "grid_view",
  "trophy.fill": "emoji_events",
  "photo.on.rectangle": "photo_library",
} as const satisfies Record<string, string> & Record<ActivityKindSymbolName, string>;

/** Return the Material Symbol alias used by Android/web, when one exists. */
export function androidSymbolName(name: string): string | undefined {
  return (ANDROID_SYMBOL_NAMES as Record<string, string | undefined>)[name];
}

/**
 * Drop-in replacement for `expo-symbols`' `SymbolView` that also renders on
 * Android. Callers keep passing a plain SF Symbol string (`icon="chevron.left"`)
 * — this resolves the Android-side Material Symbol automatically instead of
 * requiring every call site to spell out `{ ios, android }`.
 */
export function SymbolView(props: ExpoSymbolViewProps) {
  if (Platform.OS === "ios" || Platform.OS === "macos" || typeof props.name !== "string") {
    return <ExpoSymbolView type="hierarchical" {...props} />;
  }
  const isBadge = props.name === "bell.badge" || props.name === "bell.badge.fill";
  const android = androidSymbolName(props.name);
  if (!android) {
    return <ExpoSymbolView type="hierarchical" {...props} />;
  }
  const symbol = (
    <ExpoSymbolView
      type="hierarchical"
      {...props}
      name={{ android, ios: props.name, web: android } as ExpoSymbolViewProps["name"]}
    />
  );
  if (!isBadge) {
    return symbol;
  }

  const size = typeof props.size === "number" ? props.size : 22;
  const dotSize = Math.round(size * 0.32);
  const dotOffset = Math.round(size * 0.04);
  const dotColor =
    props.tintColor === "white" || props.tintColor === "#ffffff"
      ? "white"
      : (colors.accent as string);

  return (
    <View
      accessible={false}
      style={{
        alignItems: "center",
        height: size,
        justifyContent: "center",
        position: "relative",
        width: size,
      }}
    >
      {symbol}
      <View
        accessible={false}
        testID="android-notification-badge-dot"
        style={{
          backgroundColor: dotColor,
          borderRadius: dotSize / 2,
          height: dotSize,
          position: "absolute",
          right: dotOffset,
          top: dotOffset,
          width: dotSize,
        }}
      />
    </View>
  );
}
