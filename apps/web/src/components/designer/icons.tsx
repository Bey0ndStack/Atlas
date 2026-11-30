import type { ResourceKind } from "@atlas/domain";
import { cn } from "@/lib/cn";

/**
 * Official AWS Architecture Icons (release 01/30/2026; see public/icons/NOTICE.md) per catalog kind. Rendered as
 * <img> so the official SVG is used unmodified in every theme.
 */
export const AWS_ICON: Record<ResourceKind, { file: string; label: string }> = {
  "aws.vpc": { file: "VirtualprivatecloudVPC", label: "Amazon VPC" },
  "aws.subnet": { file: "Privatesubnet", label: "Subnet" },
  "aws.route_table": { file: "AmazonVPCRouter", label: "Amazon VPC Router" },
  "aws.internet_gateway": { file: "AmazonVPCInternetGateway", label: "Internet gateway" },
  "aws.nat_gateway": { file: "AmazonVPCNATGateway", label: "NAT gateway" },
  "aws.security_group": { file: "SecurityIdentity", label: "Security, Identity & Compliance" },
  "aws.alb": { file: "ElasticLoadBalancingApplicationLoadBalancer", label: "Application Load Balancer" },
  "aws.ecs_cluster": { file: "AmazonElasticContainerService", label: "Amazon ECS" },
  "aws.ecs_service": { file: "AmazonElasticContainerServiceService", label: "Amazon ECS service" },
  "aws.ecs_task_definition": { file: "AmazonElasticContainerServiceTask", label: "Amazon ECS task" },
  "aws.rds_postgres": { file: "AmazonRDS", label: "Amazon RDS" },
  "aws.s3_bucket": { file: "AmazonSimpleStorageServiceBucket", label: "Amazon S3 bucket" },
  "aws.iam_role": { file: "AWSIdentityAccessManagementRole", label: "IAM role" },
  "aws.ecr_repository": { file: "AmazonElasticContainerRegistryRegistry", label: "Amazon ECR registry" },
  "aws.autoscaling_group": { file: "AmazonEC2AutoScaling", label: "Amazon EC2 Auto Scaling" },
  "aws.eks_cluster": { file: "AmazonElasticKubernetesService", label: "Amazon EKS" },
  "aws.eks_node_group": { file: "AmazonEC2", label: "Amazon EC2" },
};

export function AwsIcon({
  kind,
  size = 20,
  className,
  tier,
}: {
  kind: ResourceKind;
  size?: number;
  className?: string;
  /** Subnets use the official public/private subnet group icons. */
  tier?: string;
}) {
  const file =
    kind === "aws.subnet" ? (tier === "public" ? "Publicsubnet" : "Privatesubnet") : AWS_ICON[kind].file;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- official SVG asset, served unmodified
    <img
      src={`/icons/aws/${file}.svg`}
      width={size}
      height={size}
      alt=""
      aria-hidden
      draggable={false}
      className={cn("shrink-0 select-none", className)}
    />
  );
}
