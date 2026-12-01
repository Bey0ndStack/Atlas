import type { ReactNode } from "react";
import { TechLogo } from "@/components/brand/tech-logo";
import { cn } from "@/lib/cn";
import { LIFECYCLE } from "@/lib/lifecycle";
import type { ProjectStageValue } from "@/server/db/schema";

/**
 * Landing "lifecycle" showcase (ADR-0018): one card per stage with an illustration. Names, descriptions and
 * availability come from lib/lifecycle.ts, so a planned stage can never be shown as working. Illustrations use
 * theme tokens, isometric (3D) projection, and the official AWS Architecture Icons / Terraform mark. They depict
 * what each stage does; they are not screenshots, and the planned stages show placeholders, not output.
 */

// ── isometric helpers ────────────────────────────────────────────────────────
const C = 0.866;
const S = 0.5;
type Pt = [number, number];
const iso =
  (ox: number, oy: number) =>
  (x: number, y: number, z = 0): Pt => [ox + (x - y) * C, oy + (x + y) * S - z];
const poly = (pts: Pt[]) => pts.map((p) => p.join(",")).join(" ");

/** An isometric box with three shaded faces. `accent` lights the top face. */
function IsoBox({
  P,
  x,
  y,
  w,
  d,
  h,
  z = 0,
  accent,
  faded,
}: {
  P: ReturnType<typeof iso>;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  z?: number;
  accent?: boolean;
  faded?: boolean;
}) {
  const t = z + h;
  const top = [P(x, y, t), P(x + w, y, t), P(x + w, y + d, t), P(x, y + d, t)];
  const right = [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, t), P(x + w, y, t)];
  const left = [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, t), P(x, y + d, t)];
  const stroke = "var(--atlas-border-strong)";
  return (
    <g opacity={faded ? 0.55 : 1}>
      <polygon points={poly(left)} fill="var(--atlas-surface)" stroke={stroke} strokeWidth={0.75} />
      <polygon points={poly(right)} fill="var(--atlas-sidebar)" stroke={stroke} strokeWidth={0.75} />
      <polygon
        points={poly(top)}
        fill={
          accent
            ? "color-mix(in srgb, var(--atlas-brand) 22%, var(--atlas-elevated))"
            : "var(--atlas-elevated)"
        }
        stroke={accent ? "var(--atlas-brand)" : stroke}
        strokeWidth={accent ? 1.25 : 0.75}
      />
    </g>
  );
}

/** An official icon lying flat on an isometric surface at world (x, y, z). */
function FlatIcon({
  ox,
  oy,
  x,
  y,
  z,
  size,
  file,
}: {
  ox: number;
  oy: number;
  x: number;
  y: number;
  z: number;
  size: number;
  file: string;
}) {
  return (
    <image
      href={`/icons/aws/${file}.svg`}
      x={x}
      y={y}
      width={size}
      height={size}
      transform={`matrix(${C},${S},${-C},${S},${ox},${oy - z})`}
    />
  );
}

const text = { fill: "var(--atlas-text)", fontSize: 11, fontFamily: "var(--font-sans)" } as const;
const mono = { fill: "var(--atlas-text-muted)", fontSize: 10, fontFamily: "var(--font-mono)" } as const;

// ── illustrations (viewBox 360 × 200) ────────────────────────────────────────
/** Atlas avatar: the Contour mark in a small circle, as it appears beside agent messages. */
function AgentAvatar({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={11} fill="var(--atlas-elevated)" stroke="var(--atlas-border-strong)" />
      <g
        transform={`translate(${cx - 8} ${cy - 8.5}) scale(0.5)`}
        fill="none"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 25 L16 6 L27 25" stroke="var(--atlas-text)" />
        <path d="M10 25 L16 14.5 L22 25" stroke="var(--atlas-text)" opacity={0.62} />
        <path d="M14 25 L16 21.5 L18 25" stroke="var(--atlas-brand)" />
      </g>
    </g>
  );
}

function Bubble({
  x,
  y,
  w,
  lines,
  user,
}: {
  x: number;
  y: number;
  w: number;
  lines: string[];
  user?: boolean;
}) {
  const h = 14 + lines.length * 15;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={11}
        fill={
          user ? "color-mix(in srgb, var(--atlas-brand) 20%, var(--atlas-elevated))" : "var(--atlas-surface)"
        }
        stroke={user ? "color-mix(in srgb, var(--atlas-brand) 55%, transparent)" : "var(--atlas-border)"}
      />
      {lines.map((l, i) => (
        <text key={l} x={x + 12} y={y + 19 + i * 15} {...text}>
          {l}
        </text>
      ))}
    </g>
  );
}

function Requirements() {
  // A short conversation with the agent; what it captured appears as saved chips.
  const chips: [string, number][] = [
    ["50k users", 76],
    ["high availability", 124],
    ["eu-west-1", 74],
  ];
  let cx = 48;
  return (
    <>
      <Bubble x={186} y={14} w={154} lines={["A shop for 50k users,", "highly available"]} user />
      <AgentAvatar cx={30} cy={78} />
      <Bubble x={48} y={64} w={168} lines={["Got it. Which AWS region", "should this run in?"]} />
      <Bubble x={250} y={114} w={90} lines={["eu-west-1"]} user />
      {chips.map(([label, w]) => {
        const x = cx;
        cx += w + 8;
        return (
          <g key={label}>
            <rect
              x={x}
              y={158}
              width={w}
              height={22}
              rx={6}
              fill="var(--atlas-elevated)"
              stroke="var(--atlas-border)"
            />
            <text
              x={x + w / 2}
              y={172.5}
              textAnchor="middle"
              {...mono}
              fontSize={9.5}
              fill="var(--atlas-text-2)"
            >
              {label}
            </text>
          </g>
        );
      })}
    </>
  );
}

function Alternatives() {
  const ox = 124;
  const oy = 92;
  const P = iso(ox, oy);
  // Drawn back to front: a larger x sits further forward in this projection.
  const bars: { x: number; h: number; icon: string; name: string; score: string; best?: boolean }[] = [
    { x: 0, h: 62, icon: "AmazonElasticContainerService", name: "ECS Fargate", score: "86", best: true },
    { x: 56, h: 48, icon: "AmazonEC2AutoScaling", name: "EC2 ASG", score: "71" },
    { x: 112, h: 36, icon: "AmazonElasticKubernetesService", name: "EKS", score: "58" },
  ];
  return (
    <>
      <polygon
        points={poly([P(-12, -12), P(152, -12), P(152, 40), P(-12, 40)])}
        fill="none"
        stroke="var(--atlas-border)"
        strokeDasharray="3 4"
      />
      {bars.map((b) => {
        const [sx, sy] = P(b.x + 14, 14, b.h);
        const [lx, ly] = P(b.x + 28, 28, 0);
        return (
          <g key={b.name}>
            <IsoBox P={P} x={b.x} y={0} w={28} d={28} h={b.h} accent={b.best} />
            <FlatIcon ox={ox} oy={oy} x={b.x + 4} y={4} z={b.h} size={20} file={b.icon} />
            <text
              x={sx}
              y={sy - 22}
              textAnchor="middle"
              {...mono}
              fill={b.best ? "var(--atlas-accent-text)" : mono.fill}
            >
              {b.score}
            </text>
            <text x={lx - 12} y={ly + 16} {...text} fontSize={10.5} textAnchor="middle">
              {b.name}
            </text>
          </g>
        );
      })}
    </>
  );
}

function VisualDesign() {
  const ox = 180;
  const oy = 40;
  const P = iso(ox, oy);
  const grid: ReactNode[] = [];
  for (let i = 0; i <= 120; i += 20) {
    grid.push(<line key={`a${i}`} x1={P(i, 0)[0]} y1={P(i, 0)[1]} x2={P(i, 120)[0]} y2={P(i, 120)[1]} />);
    grid.push(<line key={`b${i}`} x1={P(0, i)[0]} y1={P(0, i)[1]} x2={P(120, i)[0]} y2={P(120, i)[1]} />);
  }
  const tiles: { x: number; y: number; icon: string; label: string; accent?: boolean }[] = [
    { x: 8, y: 8, icon: "ElasticLoadBalancingApplicationLoadBalancer", label: "alb" },
    { x: 8, y: 74, icon: "AmazonElasticContainerServiceService", label: "ecs" },
    { x: 74, y: 74, icon: "AmazonRDS", label: "rds", accent: true },
  ];
  const link = (a: Pt, b: Pt) => (
    <path
      d={`M${a.join(" ")} L${b.join(" ")}`}
      stroke="var(--atlas-brand)"
      strokeWidth={1.5}
      strokeDasharray="4 3"
      fill="none"
    />
  );
  return (
    <>
      <polygon
        points={poly([P(0, 0), P(120, 0), P(120, 120), P(0, 120)])}
        fill="var(--atlas-surface)"
        stroke="var(--atlas-border-strong)"
      />
      <g stroke="var(--atlas-border)" strokeWidth={0.75}>
        {grid}
      </g>
      {link(P(27, 46, 10), P(27, 74, 10))}
      {link(P(46, 93, 10), P(74, 93, 10))}
      {tiles.map((t) => (
        <g key={t.label}>
          <IsoBox P={P} x={t.x} y={t.y} w={38} d={38} h={10} accent={t.accent} />
          <FlatIcon ox={ox} oy={oy} x={t.x + 7} y={t.y + 7} z={10} size={24} file={t.icon} />
        </g>
      ))}
      <g transform="translate(18 34)">
        <rect
          width={92}
          height={42}
          rx={6}
          fill="var(--atlas-elevated)"
          stroke="var(--atlas-border-strong)"
        />
        <text x={10} y={17} {...mono}>
          inspector
        </text>
        <text x={10} y={32} {...text} fontSize={10.5}>
          multi_az: true
        </text>
      </g>
    </>
  );
}

function Validation() {
  const ox = 128;
  const oy = 84;
  const P = iso(ox, oy);
  const layers = [
    { z: 0, label: "data" },
    { z: 20, label: "compute" },
    { z: 40, label: "network" },
  ];
  const findings: [string, boolean][] = [
    ["SEC-001", true],
    ["AV-002", true],
    ["NET-001", false],
  ];
  return (
    <>
      {layers.map((l, i) => {
        const [lx, ly] = P(0, 78, l.z + 4);
        return (
          <g key={l.label}>
            <IsoBox P={P} x={0} y={0} w={78} d={78} h={8} z={l.z} accent={i === 2} />
            <text x={lx - 8} y={ly + 4} {...mono} textAnchor="end">
              {l.label}
            </text>
          </g>
        );
      })}
      <FlatIcon ox={ox} oy={oy} x={27} y={27} z={48} size={24} file="SecurityIdentity" />
      <g transform="translate(216 44)">
        {findings.map(([id, resolved], i) => (
          <g key={id} transform={`translate(0 ${i * 30})`}>
            <rect width={128} height={24} rx={5} fill="var(--atlas-surface)" stroke="var(--atlas-border)" />
            <text
              x={10}
              y={15.5}
              {...mono}
              fill="var(--atlas-text-2)"
              textDecoration={resolved ? "line-through" : undefined}
            >
              {id}
            </text>
            <text x={118} y={15.5} {...mono} textAnchor="end">
              {resolved ? "fixed" : "passes"}
            </text>
          </g>
        ))}
        <g transform="translate(0 96)">
          <rect width={128} height={26} rx={6} fill="var(--atlas-btn-bg)" stroke="var(--atlas-btn-border)" />
          <text
            x={64}
            y={17}
            textAnchor="middle"
            fontSize={11}
            fontWeight={600}
            fill="var(--atlas-btn-text)"
            fontFamily="var(--font-sans)"
          >
            0 blocking · approved
          </text>
        </g>
      </g>
    </>
  );
}

function Terraform() {
  // An illustrative sample of the kind of code M6 will generate. It is labelled as an example and is not output.
  const kw = "var(--atlas-accent-text)";
  const str = "var(--atlas-text)";
  const attr = "var(--atlas-text-2)";
  const num = "var(--atlas-warning)";
  const punct = "var(--atlas-text-muted)";
  const lines: [string, string][][] = [
    [
      ["resource ", kw],
      ['"aws_ecs_service" "web" ', str],
      ["{", punct],
    ],
    [
      ["  name          ", attr],
      ["= ", punct],
      ['"shop-web"', str],
    ],
    [
      ["  launch_type   ", attr],
      ["= ", punct],
      ['"FARGATE"', str],
    ],
    [
      ["  desired_count ", attr],
      ["= ", punct],
      ["3", num],
    ],
    [
      ["  network_configuration ", attr],
      ["{", punct],
    ],
    [
      ["    subnets ", attr],
      ["= ", punct],
      ["var.private_subnets", str],
    ],
    [
      ["  ", punct],
      ["}", punct],
    ],
    [["}", punct]],
  ];
  return (
    <>
      <g transform="translate(22 64)">
        <TechLogo name="terraform" size={52} />
      </g>
      <rect
        x={92}
        y={22}
        width={252}
        height={158}
        rx={8}
        fill="var(--atlas-surface)"
        stroke="var(--atlas-border-strong)"
        strokeDasharray="4 4"
      />
      <text x={106} y={42} {...mono} fontSize={9.5}>
        main.tf · example
      </text>
      <line x1={92} x2={344} y1={52} y2={52} stroke="var(--atlas-border)" />
      {lines.map((parts, i) => (
        <text
          key={i}
          x={106}
          y={70 + i * 13.5}
          fontFamily="var(--font-mono)"
          fontSize={9.5}
          xmlSpace="preserve"
        >
          {parts.map(([t, fill], j) => (
            <tspan key={j} fill={fill}>
              {t}
            </tspan>
          ))}
        </text>
      ))}
    </>
  );
}

function Review() {
  const ox = 150;
  const oy = 56;
  const P = iso(ox, oy);
  return (
    <>
      {[0, 1, 2].map((i) => (
        <IsoBox key={i} P={P} x={i * 6} y={0} w={70} d={92} h={4} z={i * 14} accent={i === 2} faded={i < 2} />
      ))}
      <g transform={`matrix(${C},${S},${-C},${S},${ox},${oy - 32})`}>
        {[0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x={24}
            y={16 + i * 16}
            width={i % 2 ? 26 : 38}
            height={4}
            rx={2}
            fill="var(--atlas-border-strong)"
          />
        ))}
      </g>
      <g transform="translate(262 128)">
        <rect
          width={72}
          height={40}
          rx={6}
          fill="var(--atlas-surface)"
          stroke="var(--atlas-border-strong)"
          strokeDasharray="4 4"
        />
        <text x={36} y={25} textAnchor="middle" {...mono}>
          .zip
        </text>
      </g>
    </>
  );
}

const ART: Record<ProjectStageValue, () => ReactNode> = {
  REQUIREMENTS: Requirements,
  ARCHITECTURE: Alternatives,
  DESIGN: VisualDesign,
  VALIDATION: Validation,
  GENERATION: Terraform,
  REVIEW: Review,
};

export function LifecycleShowcase() {
  return (
    <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {LIFECYCLE.map((s, i) => {
        const Art = ART[s.stage];
        return (
          <li
            key={s.stage}
            className={cn(
              "bg-sidebar flex flex-col overflow-hidden rounded-lg border",
              s.available ? "border-line" : "border-line border-dashed",
            )}
          >
            <div className="border-line bg-bg relative border-b">
              <div
                className="atlas-dot-grid atlas-dot-grid--soft pointer-events-none absolute inset-0"
                aria-hidden
              />
              <svg
                viewBox="0 0 360 200"
                className="relative block w-full"
                role="img"
                aria-label={`${s.label} illustration`}
              >
                <Art />
              </svg>
            </div>
            <div className="flex flex-1 flex-col gap-2 p-5">
              <span className="text-fg-muted font-mono text-xs">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="text-base font-semibold tracking-[-0.01em]">{s.label}</h3>
              <p className="text-fg-2 text-[13px] leading-relaxed">{s.description}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
