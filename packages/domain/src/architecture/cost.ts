import type { ArchitectureIR, Resource } from "../ir/architecture-ir";

/**
 * Rough cost assumptions derived from an architecture (ALT-02). This is deliberately **not** a price: it names the
 * billable components and the quantities Atlas assumed, so alternatives can be compared on what drives cost.
 * Region-specific monthly estimates from the AWS Price List API are a separate, later step (COST-01).
 */
export type CostProfile = {
  basis: "rough_assumptions";
  disclaimer: string;
  drivers: string[];
  excluded: string[];
};

export const COST_DISCLAIMER =
  "Rough assumptions from the architecture, not a price. Region-specific monthly estimates from the AWS Price List API come with cost estimation.";

const v = (r: Resource, k: string) => r.properties[k]?.value;
const known = (x: unknown, unit = "") => (x === undefined ? "unknown" : `${x}${unit}`);

export function costProfile(ir: ArchitectureIR): CostProfile {
  const active = ir.resources.filter((r) => r.provenance.state !== "rejected");
  const of = (kind: Resource["kind"]) => active.filter((r) => r.kind === kind);
  const drivers: string[] = [];
  const region = ir.provider.region.value;
  drivers.push(`On-demand pricing${region ? ` in ${region}` : " (region unknown)"}, 730 hours a month`);

  for (const svc of of("aws.ecs_service")) {
    const task = active.find((t) => t.kind === "aws.ecs_task_definition");
    const cpu = task ? Number(v(task, "cpu")) / 1024 : undefined;
    const mem = task ? Number(v(task, "memory")) / 1024 : undefined;
    drivers.push(
      `${known(v(svc, "desired_count"))} Fargate task(s) × ${Number.isFinite(cpu) ? cpu : "?"} vCPU / ${Number.isFinite(mem) ? mem : "?"} GB, always on`,
    );
  }
  for (const asg of of("aws.autoscaling_group"))
    drivers.push(
      `${known(v(asg, "desired_capacity"))}× ${known(v(asg, "instance_type"))} EC2 instances (scales up to ${known(v(asg, "max_size"))})`,
    );
  if (of("aws.eks_cluster").length) drivers.push("EKS control plane: fixed hourly fee per cluster");
  for (const ng of of("aws.eks_node_group"))
    drivers.push(
      `${known(v(ng, "desired_size"))}× ${known(v(ng, "instance_type"))} worker nodes (scales up to ${known(v(ng, "max_size"))})`,
    );
  const nat = of("aws.nat_gateway").length;
  if (nat) drivers.push(`${nat}× NAT gateway: hourly charge plus per-GB data processing`);
  for (const _alb of of("aws.alb"))
    drivers.push("Application Load Balancer: hourly charge plus capacity units (LCU)");
  for (const db of of("aws.rds_postgres")) {
    const multi = v(db, "multi_az") === true;
    drivers.push(
      `RDS PostgreSQL ${known(v(db, "instance_class"))}${multi ? ", Multi-AZ (about twice the instance hours)" : ", single-AZ"}, ${known(v(db, "allocated_storage_gb"), " GB")} storage, ${known(v(db, "backup_retention_days"), "-day")} backups`,
    );
  }
  if (of("aws.s3_bucket").length) drivers.push("S3 storage and requests: volume not yet specified");
  if (of("aws.ecr_repository").length) drivers.push("ECR image storage (usually small)");
  return {
    basis: "rough_assumptions",
    disclaimer: COST_DISCLAIMER,
    drivers,
    excluded: [
      "Data transfer out of AWS and between AZs",
      "CloudWatch logs and metrics volume",
      "Savings Plans / Reserved Instance discounts",
      "Support plans and taxes",
    ],
  };
}
