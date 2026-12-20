import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

/** Authored Markdown as page text, keeping line breaks as typed (H45). */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div
      className={cn(
        "space-y-2 wrap-anywhere text-pretty",
        "[&_p]:whitespace-pre-line [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
        "[&_a]:underline [&_strong]:font-semibold [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold",
        "[&_code]:rounded-control [&_code]:bg-muted [&_code]:px-1 [&_code]:text-[0.9em]",
        "[&_:is(h1,h2,h3):not(:first-child)]:pt-2",
        "[&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3",
        className,
      )}
    >
      <ReactMarkdown
        components={{
          a: ({ node: _node, ...props }) => (
            <a {...props} target="_blank" rel="noopener noreferrer nofollow" />
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
