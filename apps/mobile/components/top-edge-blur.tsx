import MaskedView from "@react-native-masked-view/masked-view";
import { View } from "react-native";
import { SystemBlur } from "@/components/system-blur";

/**
 * H55: the system blur that fades out under a screen's top controls once content scrolls beneath
 * them. Drawn as a plain view, so unlike a populated native bar it never takes the touches of
 * the floating buttons over it.
 */
export function TopEdgeBlur({ height }: { height: number }) {
  return (
    <MaskedView
      pointerEvents="none"
      style={{ height, left: 0, position: "absolute", right: 0, top: 0, zIndex: 5 }}
      maskElement={
        <View
          style={{
            experimental_backgroundImage:
              "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 82%, rgba(0,0,0,0) 100%)",
            flex: 1,
          }}
        />
      }
    >
      <SystemBlur intensity={80} />
    </MaskedView>
  );
}
