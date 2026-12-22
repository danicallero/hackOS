import {
  RNHostView,
  Button as SwiftButton,
  Host as SwiftHost,
  Image as SwiftImage,
  Label as SwiftLabel,
  Menu as SwiftMenu,
  Section as SwiftSection,
  Toggle as SwiftToggle,
} from "@expo/ui/swift-ui";
import { disabled as disabledModifier } from "@expo/ui/swift-ui/modifiers";
import type { ReactNode } from "react";
import type { AppMenuAction, AppMenuProps } from "@/components/app-menu-types";

/**
 * The community `MenuView` passes only SF Symbol names, so app images need SwiftUI `Label` icons.
 */
export function AssetImageMenu({ actions, onPressAction, style, testID, children }: AppMenuProps) {
  const render = (action: AppMenuAction): ReactNode => {
    if (action.attributes?.hidden) return null;
    const key = action.id ?? action.title;
    if (action.subactions?.length) {
      const items = action.subactions.map(render);
      return action.displayInline ? (
        <SwiftSection key={key} title={action.title || undefined}>
          {items}
        </SwiftSection>
      ) : (
        <SwiftMenu key={key} label={action.title}>
          {items}
        </SwiftMenu>
      );
    }
    const fire = () => onPressAction?.({ nativeEvent: { event: key } });
    const modifiers = action.attributes?.disabled ? [disabledModifier(true)] : undefined;
    const systemImage = typeof action.image === "string" ? action.image : undefined;
    const label = action.assetImage ? (
      <SwiftLabel title={action.title} icon={<SwiftImage assetName={action.assetImage} />} />
    ) : undefined;
    if (action.state === "on" || action.state === "off") {
      return (
        <SwiftToggle
          key={key}
          label={label ? undefined : action.title}
          systemImage={label ? undefined : systemImage}
          isOn={action.state === "on"}
          onIsOnChange={fire}
          modifiers={modifiers}
        >
          {label}
        </SwiftToggle>
      );
    }
    return (
      <SwiftButton
        key={key}
        label={label ? undefined : action.title}
        systemImage={label ? undefined : systemImage}
        role={action.attributes?.destructive ? "destructive" : undefined}
        modifiers={modifiers}
        onPress={fire}
      >
        {label}
      </SwiftButton>
    );
  };
  return (
    <SwiftHost matchContents style={style} testID={testID} ignoreSafeArea="all">
      <SwiftMenu
        label={
          <RNHostView matchContents>
            {/* biome-ignore lint/complexity/noUselessFragments: SwiftMenu's label prop needs a ReactElement, children is a ReactNode */}
            <>{children}</>
          </RNHostView>
        }
      >
        {actions.map(render)}
      </SwiftMenu>
    </SwiftHost>
  );
}
