import ReactMarkdown from "react-markdown";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { cn } from "@/lib/utils";

/** H45: line breaks stay as typed. */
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
          a: ({ node: _node, children: text, ...props }) => (
            <a {...props} target="_blank" rel="noopener noreferrer nofollow">
              {text}
              <NewTabNote />
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
