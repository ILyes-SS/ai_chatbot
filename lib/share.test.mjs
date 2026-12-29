// Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { toPublicMessages } from "./share.ts";

test("a shared chat keeps only what is safe to publish", () => {
  const [message] = toPublicMessages([
    {
      id: "1",
      role: "assistant",
      parts: [
        { type: "reasoning", text: "private thoughts" },
        { type: "text", text: "hello", providerMetadata: { google: { secret: 1 } } },
        { type: "file", mediaType: "image/png", filename: "a.png", url: "data:image/png;base64,AA" },
        { type: "file", mediaType: "image/png", filename: "b.png", url: "https://tracker.example/b.png" },
      ],
      metadata: {
        groundingMetadata: { secret: 1 },
        sources: [{ url: "https://ok.example", title: "ok", extra: 1 }, { url: "javascript:alert(1)" }],
      },
    },
  ]);
  assert.deepEqual(message, {
    id: "1",
    role: "assistant",
    parts: [
      { type: "text", text: "hello" },
      { type: "file", mediaType: "image/png", filename: "a.png", url: "data:image/png;base64,AA" },
    ],
    metadata: { sources: [{ url: "https://ok.example", title: "ok" }] },
  });
});

test("messages without parts or metadata do not break sharing", () => {
  assert.deepEqual(toPublicMessages([{ id: "1", role: "user" }]), [
    { id: "1", role: "user", parts: [], metadata: { sources: [] } },
  ]);
});
