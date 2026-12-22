import { Button } from "@/components/ui/button";

type ButtonProps = React.ComponentProps<typeof Button>;

export function SubmitButton({
  pending,
  children,
  ...props
}: ButtonProps & {
  pending?: boolean;
}) {
  return (
    <Button type="submit" {...props} loading={pending}>
      {children}
    </Button>
  );
}
