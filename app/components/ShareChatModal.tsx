"use client";

import { useEffect, useState } from "react";
import { getShareId, shareConversation, unshareConversation } from "@/actions/conversations";
import { useToast } from "@/app/stores/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** Mount it to open it. */
export default function ShareChatModal({ chatId, onClose }: { chatId: string; onClose: () => void }) {
  // undefined while loading, null when the chat is not shared
  const [shareId, setShareId] = useState<string | null>();
  const [pending, setPending] = useState(false);
  const { showToast } = useToast();
  // Phones get their own share sheet.
  const hasShareSheet = "share" in navigator && matchMedia("(pointer: coarse)").matches;
  const url = shareId ? `${window.location.origin}/share/${shareId}` : "";

  useEffect(() => {
    getShareId(chatId).then(setShareId, () => setShareId(null));
  }, [chatId]);

  const run = async (work: () => Promise<void>) => {
    setPending(true);
    try {
      await work();
    } catch {
      showToast("Something went wrong. Please try again.", "error");
    } finally {
      setPending(false);
    }
  };

  const share = () => run(async () => {
    const result = await shareConversation(chatId);
    if (!result.success) return showToast(result.error, "error");
    if (shareId) showToast("The link now shows the latest messages.", "success");
    setShareId(result.shareId);
  });

  const unshare = () => run(async () => {
    const result = await unshareConversation(chatId);
    if (!result.success) return showToast(result.error, "error");
    setShareId(null);
    showToast("The link no longer works.", "success");
  });

  const send = () => run(async () => {
    try {
      if (hasShareSheet) return await navigator.share({ url });
      await navigator.clipboard.writeText(url);
      showToast("Link copied.", "success");
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as Error).name !== "AbortError") throw e;
    }
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>Share chat</DialogTitle>
        <DialogDescription>
          Anyone with the link can read this chat, including its attachments. Messages you send later stay private.
        </DialogDescription>
        {shareId ? (
          <>
            <input
              readOnly
              aria-label="Public link"
              value={url}
              onFocus={(e) => e.target.select()}
              className="w-full min-w-0 rounded-lg bg-muted px-3 py-2 text-base md:text-sm outline-none"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="destructive" size="lg" className="mr-auto" disabled={pending} onClick={unshare}>Stop sharing</Button>
              <Button variant="ghost" size="lg" disabled={pending} onClick={share}>Update link</Button>
              <Button size="lg" disabled={pending} onClick={send}>{hasShareSheet ? "Send link" : "Copy link"}</Button>
            </div>
          </>
        ) : (
          <Button size="lg" disabled={pending || shareId === undefined} onClick={share}>Create public link</Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
