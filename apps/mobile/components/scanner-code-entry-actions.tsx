import { ScannerActionRow } from "@/components/scanner-action-button";

export interface ScannerCodeEntryActionsProps {
  cancelLabel: string;
  submitLabel: string;
  disabled: boolean;
  testID: string;
  onCancel: () => void;
  onSubmit: () => void;
}

export function ScannerCodeEntryActions(props: ScannerCodeEntryActionsProps) {
  return (
    <ScannerActionRow
      size="regular"
      gap={8}
      actions={[
        { label: props.cancelLabel, onPress: props.onCancel },
        {
          label: props.submitLabel,
          primary: true,
          testID: props.testID,
          disabled: props.disabled,
          onPress: props.onSubmit,
        },
      ]}
    />
  );
}
