import { cn } from "@/lib/utils";
import s from "./Sea.module.css";

/** The drawn sea at the bottom of a page. Size it with className. The pictures are in public/art. */
export default function Sea({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn(s.sea, className)}>
      <img src="/art/sun.svg" alt="" className={s.sun} />
      <img src="/art/cloud.svg" alt="" className={s.cloud} />
      <img src="/art/cloud.svg" alt="" className={s.cloud} />
      <img src="/art/gulls.svg" alt="" className={s.gulls} />
      <div className={cn(s.wave, s.back)} />
      <img src="/art/lighthouse.svg" alt="" className={s.lighthouse} />
      <div className={cn(s.wave, s.mid)} />
      <div className={s.boat}><img src="/art/boat.svg" alt="" /></div>
      <div className={cn(s.wave, s.front)} />
    </div>
  );
}
