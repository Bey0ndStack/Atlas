/**
 * Landing illustration (ADR-0018): map contour lines under a small AWS architecture that Atlas has checked.
 * Decorative, drawn on theme tokens so it follows dark and light themes. It illustrates the product's idea;
 * it is not a screenshot and shows no Terraform output.
 */
const CONTOURS = [
  "M260 60 C350 58 452 118 470 206 C488 296 410 372 300 380 C186 388 62 336 50 236 C38 140 150 62 260 60 Z",
  "M262 96 C334 96 416 142 428 212 C440 282 380 340 296 344 C206 348 104 310 96 232 C88 158 180 96 262 96 Z",
  "M266 132 C320 134 378 168 386 218 C394 270 350 306 292 308 C226 310 150 284 144 228 C138 176 206 130 266 132 Z",
  "M270 168 C306 170 342 192 346 224 C350 256 322 276 288 276 C244 276 196 260 194 224 C192 192 234 166 270 168 Z",
];

/** Official AWS Architecture Icons (public/icons/aws, same files as the designer canvas). */
function Node({
  x,
  y,
  w,
  label,
  kind,
  icon,
}: {
  x: number;
  y: number;
  w: number;
  label: string;
  kind: string;
  icon: string;
}) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={44}
        rx={8}
        fill="var(--atlas-surface)"
        stroke="var(--atlas-border-strong)"
      />
      <image href={`/icons/aws/${icon}.svg`} x={x + 10} y={y + 12} width={20} height={20} />
      <text x={x + 40} y={y + 20} fontSize={12} fontWeight={500} fill="var(--atlas-text)">
        {label}
      </text>
      <text
        x={x + 40}
        y={y + 34}
        fontSize={10.5}
        fontFamily="var(--font-mono)"
        fill="var(--atlas-text-muted)"
      >
        {kind}
      </text>
    </g>
  );
}

export function HeroContour({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 420" className={className} aria-hidden fontFamily="var(--font-sans)">
      <g fill="none" transform="translate(30 6)">
        {CONTOURS.map((d, i) => (
          <path
            key={d}
            d={d}
            stroke="var(--atlas-border-strong)"
            strokeOpacity={0.35 + i * 0.15}
            strokeWidth={1}
          />
        ))}
      </g>

      {/* VPC boundary */}
      <rect
        x={100}
        y={136}
        width={392}
        height={176}
        rx={10}
        fill="none"
        stroke="var(--atlas-border-strong)"
        strokeDasharray="4 4"
      />
      <text x={114} y={156} fontSize={10.5} fontFamily="var(--font-mono)" fill="var(--atlas-text-muted)">
        vpc – eu-west-1 – 2 AZ
      </text>

      {/* edges */}
      <g stroke="var(--atlas-edge)" strokeWidth={1.25} fill="none">
        <path d="M200 214 V244" />
        <path d="M284 266 H308" />
      </g>
      <Node
        x={116}
        y={170}
        w={168}
        label="Web ALB"
        kind="aws.alb"
        icon="ElasticLoadBalancingApplicationLoadBalancer"
      />
      <Node
        x={116}
        y={244}
        w={168}
        label="Storefront"
        kind="aws.ecs_service"
        icon="AmazonElasticContainerServiceService"
      />
      <Node x={308} y={244} w={168} label="Orders DB" kind="aws.rds_postgres" icon="AmazonRDS" />

      {/* validation result */}
      <path d="M392 288 V352" stroke="var(--atlas-edge)" strokeDasharray="3 4" />
      <g>
        <rect
          x={296}
          y={352}
          width={196}
          height={36}
          rx={8}
          fill="var(--atlas-surface)"
          stroke="var(--atlas-border-strong)"
        />
        <circle cx={316} cy={370} r={8} fill="var(--atlas-btn-bg)" />
        <path
          d="M312 370 l3 3 l5 -6"
          stroke="var(--atlas-btn-text)"
          strokeWidth={1.8}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x={332} y={374} fontSize={12} fontWeight={500} fill="var(--atlas-text)">
          0 blocking – approved
        </text>
      </g>
    </svg>
  );
}
