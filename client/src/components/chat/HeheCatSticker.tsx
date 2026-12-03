import { useEffect, useRef, useState, type CSSProperties } from "react";
import "./hehe-cat-sticker.css";

type Finish = "gold" | "aurora" | "nebula";

const ratios: Record<Finish, number> = {
  gold: 165 / 130,
  aurora: 220 / 194,
  nebula: 1,
};

const particles = [
  { x: "0%", y: "14%", drift: "-14px", lift: "-6px", drop: "19px", duration: "4.8s", delay: "-.8s" },
  { x: "100%", y: "15%", drift: "13px", lift: "-7px", drop: "17px", duration: "5.7s", delay: "-2.3s" },
  { x: "100%", y: "39%", drift: "12px", lift: "-4px", drop: "21px", duration: "4.2s", delay: "-3.6s" },
  { x: "100%", y: "77%", drift: "10px", lift: "-5px", drop: "17px", duration: "5.3s", delay: "-1.6s" },
  { x: "0%", y: "54%", drift: "-11px", lift: "-5px", drop: "17px", duration: "4.6s", delay: "-2.8s" },
  { x: "0%", y: "81%", drift: "-12px", lift: "-3px", drop: "21px", duration: "5.9s", delay: "-4.8s" },
] as const;

export function HeheCatSticker({ src, finish }: { src: string; finish: Finish }) {
  const frame = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(ratios[finish]);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReduceMotion(motion.matches);
    syncMotion();
    motion.addEventListener("change", syncMotion);
    let stopFrame: (() => void) | undefined;
    let visible = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (visible === entry.isIntersecting) return;
      visible = entry.isIntersecting;
      node.dataset.visible = String(visible);
      if (visible) {
        void import("./renderHeheCatFrame").then(({ renderHeheCatFrame }) => {
          if (visible && !stopFrame) stopFrame = renderHeheCatFrame(node, finish);
        }).catch(() => { /* The CSS frame remains visible. */ });
      } else {
        stopFrame?.();
        stopFrame = undefined;
      }
    });
    observer.observe(node);
    return () => {
      visible = false;
      observer.disconnect();
      motion.removeEventListener("change", syncMotion);
      stopFrame?.();
    };
  }, [finish]);

  const image = reduceMotion ? src.replace(/AAAAM\/([^/]+)\.gif$/, "AAAAe/$1.png") : src;
  return (
    <div
      ref={frame}
      className="hehe-cat-sticker"
      data-finish={finish}
      style={{ "--photo-ratio": ratio } as CSSProperties}
    >
      <img
        src={image}
        alt="Sticker Hehe Cat Mythic"
        loading="lazy"
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (naturalHeight) setRatio(naturalWidth / naturalHeight);
        }}
      />
      <span className="hehe-cat-sparks" aria-hidden="true">
        {particles.map(({ x, y, drift, lift, drop, duration, delay }) => (
          <i key={y} style={{
            "--x": x, "--y": y, "--drift": drift, "--lift": lift, "--drop": drop,
            "--duration": duration, "--delay": delay,
          } as CSSProperties} />
        ))}
      </span>
    </div>
  );
}
