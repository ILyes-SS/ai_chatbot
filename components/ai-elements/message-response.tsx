"use client";

import { cn } from "@/lib/utils";
import { cjk } from "@streamdown/cjk";
import { type ComponentProps, memo, useEffect, useState } from "react";
import { Streamdown } from "streamdown";

type Plugins = NonNullable<ComponentProps<typeof Streamdown>["plugins"]>;

// Code highlighting, math and diagrams are large, so each loads when a message first needs it.
const optional: { needed: RegExp; load: () => Promise<Partial<Plugins>> }[] = [
  { needed: /```|~~~/, load: () => import("@streamdown/code").then(({ code }) => ({ code })) },
  { needed: /\$\$/, load: () => import("@streamdown/math").then(({ math }) => ({ math })) },
  { needed: /```mermaid/, load: () => import("@streamdown/mermaid").then(({ mermaid }) => ({ mermaid })) },
];
let loaded: Plugins = { cjk };

function usePlugins(text: string) {
  const [plugins, setPlugins] = useState(loaded);
  const wanted = optional.map(({ needed }) => (needed.test(text) ? "1" : "0")).join("");

  useEffect(() => {
    let active = true;
    optional.forEach(({ load }, i) => {
      if (wanted[i] === "0") return;
      load()
        .then((plugin) => {
          const [name] = Object.keys(plugin) as (keyof Plugins)[];
          if (!loaded[name]) loaded = { ...loaded, ...plugin };
          if (active) setPlugins(loaded);
        })
        .catch((e) => console.error("Failed to load a message plugin", e));
    });
    return () => {
      active = false;
    };
  }, [wanted]);

  return plugins;
}

const MessageResponse = memo(({ className, children, ...props }: ComponentProps<typeof Streamdown>) => {
  const plugins = usePlugins(children ?? "");
  return (
    <Streamdown
      // Streamdown keeps blocks it already rendered, so start over when a plugin arrives.
      key={Object.keys(plugins).sort().join()}
      className={cn("size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0", className)}
      plugins={plugins}
      {...props}
    >
      {children}
    </Streamdown>
  );
});

MessageResponse.displayName = "MessageResponse";

export default MessageResponse;
