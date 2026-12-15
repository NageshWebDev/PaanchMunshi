"use client";

import { useEffect, useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "framer-motion";
import { botById, statusLabel, type BotAccessory, type BotId, type BotStatus } from "@/lib/bots";

type Gaze = { x: number; y: number };

const gazeTargets = new Set<(point: Gaze) => void>();
let gazeListening = false;
let gazeFrame = 0;
let gazePoint: Gaze = { x: 0, y: 0 };

function ensureGaze() {
  if (gazeListening || typeof window === "undefined") return;
  gazeListening = true;
  window.addEventListener(
    "mousemove",
    (event) => {
      gazePoint = { x: event.clientX, y: event.clientY };
      if (gazeFrame) return;
      gazeFrame = requestAnimationFrame(() => {
        gazeFrame = 0;
        for (const target of gazeTargets) target(gazePoint);
      });
    },
    { passive: true },
  );
}

/** Shift each glyph so its ink is centered on (12, 12) before the badge scale. */
const ACCESSORY_NUDGE: Record<BotAccessory, string> = {
  envelope: "translate(0 -1)",
  scissors: "translate(0.25 0)",
  lightning: "",
  ledger: "",
  star: "translate(0 0.5)",
};

function accessoryStroke(color: string, strokeWidth: number) {
  return {
    fill: "none",
    stroke: color,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    vectorEffect: "non-scaling-stroke" as const,
  };
}

function Accessory({ kind, color, size }: { kind: BotAccessory; color: string; size: number }) {
  const pen = accessoryStroke(color, (2 * size) / 96);
  let glyph = (
    <path d="M12 3 L14.6 8.8 L21 9.4 L16.2 13.6 L17.6 20 L12 16.6 L6.4 20 L7.8 13.6 L3 9.4 L9.4 8.8 Z" {...pen} />
  );
  if (kind === "envelope") {
    glyph = (
      <g>
        <rect x="2" y="6" width="20" height="14" rx="2" {...pen} />
        <path d="M3 8 L12 14 L21 8" {...pen} />
      </g>
    );
  } else if (kind === "scissors") {
    glyph = (
      <g>
        <circle cx="6" cy="6" r="2.5" {...pen} />
        <circle cx="6" cy="18" r="2.5" {...pen} />
        <path d="M8.2 7.6 L20 18" {...pen} />
        <path d="M8.2 16.4 L20 6" {...pen} />
      </g>
    );
  } else if (kind === "lightning") {
    glyph = <path d="M13 2 L5 13 H11 L9 22 L19 10 H13 Z" {...pen} />;
  } else if (kind === "ledger") {
    glyph = (
      <g>
        <rect x="4" y="3" width="16" height="18" rx="1.5" {...pen} />
        <path d="M8 3 V21" {...pen} />
        <path d="M11 8 H17" {...pen} />
        <path d="M11 12 H17" {...pen} />
        <path d="M11 16 H15" {...pen} />
      </g>
    );
  }
  const nudge = ACCESSORY_NUDGE[kind];
  return nudge ? <g transform={nudge}>{glyph}</g> : glyph;
}

function Eye({
  cx,
  blink,
  ox,
  oy,
  sleeping,
  happy,
}: {
  cx: number;
  blink: MotionValue<number>;
  ox: MotionValue<number>;
  oy: MotionValue<number>;
  sleeping: boolean;
  happy: boolean;
}) {
  const pupilCx = useTransform(ox, (value) => cx + value);
  const pupilCy = useTransform(oy, (value) => 40 + value);
  const open = useTransform(blink, (value) => value);
  if (sleeping || happy) {
    return (
      <path
        d={`M${cx - 11} ${happy ? 42 : 40} Q${cx} ${happy ? 30 : 33} ${cx + 11} ${happy ? 42 : 40}`}
        fill="none"
        stroke="white"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    );
  }
  return (
    <motion.g style={{ scaleY: open, transformOrigin: `${cx}px 40px` }}>
      <ellipse cx={cx} cy={40} rx={11} ry={12} fill="white" />
      <motion.circle cx={pupilCx} cy={pupilCy} r={4.6} fill="#1f2937" />
    </motion.g>
  );
}

export function BotAvatar({
  botId,
  size = 48,
  status = "idle",
  quiet = false,
}: {
  botId: BotId | string;
  size?: number;
  status?: BotStatus;
  quiet?: boolean;
}) {
  const bot = botById(botId);
  const reduced = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const ox = useMotionValue(0);
  const oy = useMotionValue(0);
  const lean = useMotionValue(0);
  const blink = useMotionValue(1);
  const motionOff = Boolean(reduced) || quiet;
  const glancing = status === "working" || status === "loading";
  const track = !motionOff && !glancing && status !== "sleeping" && status !== "happy";

  useEffect(() => {
    if (glancing && !motionOff) {
      let frame = 0;
      const started = performance.now();
      const tick = (now: number) => {
        const u = ((now - started) / 1000) % 4.2;
        const glide = (from: number, to: number, start: number, end: number) => {
          if (u <= start) return from;
          if (u >= end) return to;
          const x = (u - start) / (end - start);
          const eased = x * x * (3 - 2 * x);
          return from + (to - from) * eased;
        };
        const glance = u < 2.1 ? glide(0, -1, 0.15, 0.7) : glide(-1, 1, 2.1, 2.7);
        const settled = u < 3.6 ? glance : glide(1, 0, 3.6, 4.2);
        ox.set(settled * 2.4);
        oy.set(-2.2 * Math.min(1, Math.abs(settled) + 0.15));
        // Keep loading upright so pulse rings stay centered; working may lean.
        lean.set(status === "working" ? settled * 5 : 0);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    ox.set(0);
    oy.set(0);
    lean.set(0);
    return undefined;
  }, [glancing, lean, motionOff, ox, oy, status]);

  useEffect(() => {
    if (!track) return;
    ensureGaze();
    const apply = (point: Gaze) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const scale = 100 / rect.width;
      const dx = (point.x - (rect.left + rect.width * 0.5)) * scale;
      const dy = (point.y - (rect.top + rect.height * 0.4)) * scale;
      const dist = Math.hypot(dx, dy) || 1;
      const clamped = Math.min(3, dist);
      ox.set((dx / dist) * clamped);
      oy.set((dy / dist) * clamped);
    };
    gazeTargets.add(apply);
    return () => {
      gazeTargets.delete(apply);
    };
  }, [ox, oy, track]);

  useEffect(() => {
    if (motionOff || status === "sleeping" || status === "happy") {
      blink.set(1);
      return;
    }
    let cancelled = false;
    let timer = 0;
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, ms);
      });
    const once = async () => {
      blink.set(0.1);
      await wait(120);
      if (cancelled) return;
      blink.set(1);
    };
    const cycle = async () => {
      while (!cancelled) {
        await wait(2000 + Math.random() * 4000);
        if (cancelled) return;
        await once();
        if (cancelled) return;
        if (Math.random() < 0.35) {
          await wait(140);
          if (cancelled) return;
          await once();
        }
      }
    };
    void cycle();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [blink, motionOff, status]);

  if (!bot) return null;

  const stroke = (3 * 100) / size;
  const inset = stroke / 2;
  const float = motionOff || status !== "idle" ? { y: 0 } : { y: [0, -2, 0, 2, 0] };
  const bounce = !motionOff && status === "needs-you";
  const happyHop = !motionOff && status === "happy";

  return (
    <div
      className="relative inline-flex shrink-0 flex-col items-center"
      style={{ width: size, opacity: bot.comingSoon ? 0.6 : 1 }}
    >
      <motion.div
        className="relative"
        style={{ width: size, height: size, rotate: lean }}
        animate={
          bounce
            ? { x: 0, y: [0, -3, 0] }
            : happyHop
              ? { x: [-4, -2.8, 0, 2.8, 4, 2.8, 0, -2.8, -4], y: [0, -2.8, -4, -2.8, 0, -2.8, -4, -2.8, 0] }
              : { x: 0, ...float }
        }
        transition={
          bounce
            ? { duration: 0.7, repeat: Infinity, ease: "easeInOut" }
            : happyHop
              ? { duration: 1.8, repeat: Infinity, ease: "linear" }
            : status === "idle" && !motionOff
              ? { duration: 3, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.35 }
        }
      >
        <svg
          ref={svgRef}
          width={size}
          height={size}
          viewBox="0 0 100 100"
          overflow="visible"
          role={quiet ? undefined : "img"}
          aria-hidden={quiet || undefined}
          aria-label={quiet ? undefined : `${bot.name}, ${bot.role}, ${statusLabel(status)}`}
        >
          <rect
            x={inset}
            y={inset}
            width={100 - stroke}
            height={100 - stroke}
            rx="22"
            fill={bot.color}
            stroke="white"
            strokeWidth={stroke}
          />
          <Eye cx={36} blink={blink} ox={ox} oy={oy} sleeping={status === "sleeping"} happy={status === "happy"} />
          <Eye cx={64} blink={blink} ox={ox} oy={oy} sleeping={status === "sleeping"} happy={status === "happy"} />
          {size > 40 ? (
          <g transform="translate(82 82)">
            <circle
              cx="0"
              cy="0"
              r="15"
              fill="white"
              stroke={bot.color}
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
            <g>
              <g transform="scale(0.9) translate(-12 -12)">
                <Accessory kind={bot.accessory} color={bot.color} size={size} />
              </g>
            </g>
          </g>
          ) : null}
        </svg>
        {status === "needs-you" ? (
          <span
            aria-hidden
            className="absolute rounded-full bg-red-500 ring-2 ring-white"
            style={{
              top: size * 0.02,
              right: size * 0.02,
              width: Math.max(8, size * 0.18),
              height: Math.max(8, size * 0.18),
            }}
          />
        ) : null}
        {status === "sleeping" ? (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute font-semibold text-foreground"
            style={{
              right: size * 0.02,
              top: 0,
              fontSize: Math.max(11, size * 0.28),
              lineHeight: 1,
            }}
            animate={motionOff ? { y: 0, opacity: 0.8 } : { y: [size * 0.12, -size * 0.4], opacity: [0, 1, 0] }}
            transition={motionOff ? { duration: 0 } : { duration: 2.2, repeat: Infinity, ease: "easeOut" }}
          >
            z
          </motion.span>
        ) : null}
        {status === "working" ? (
          <span
            className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 gap-0.5"
            style={{ top: Math.round(-size * 0.05) }}
            aria-hidden
          >
            {[0, 1, 2].map((index) => (
              <motion.span
                key={index}
                className="block size-1 rounded-full"
                style={{ backgroundColor: bot.color }}
                animate={motionOff ? { opacity: 0.85 } : { opacity: [0.25, 0.25, 1, 1, 0.25] }}
                transition={
                  motionOff
                    ? { duration: 0 }
                    : { duration: 1.8, repeat: Infinity, delay: index * 0.28, ease: "easeInOut", times: [0, 0.15, 0.3, 0.72, 1] }
                }
              />
            ))}
          </span>
        ) : null}
      </motion.div>
    </div>
  );
}
