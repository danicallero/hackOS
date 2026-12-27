// biome-ignore lint/style/noRestrictedImports: the one place that wraps it (H55).
import { Modal, type ModalProps } from "react-native";
import { DetachedBackdrop } from "@/components/glass-backdrop";

/** H55: every `Modal` of the app, cut off from the glass of the page that opened it. */
export function WindowModal({ children, ...props }: ModalProps) {
  return (
    <Modal {...props}>
      <DetachedBackdrop>{children}</DetachedBackdrop>
    </Modal>
  );
}
