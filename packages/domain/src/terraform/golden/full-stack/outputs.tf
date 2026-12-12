output "vpc_ids" {
  description = "VPC ids by Atlas resource id."
  value       = module.network.vpc_ids
}

output "subnet_ids" {
  description = "Subnet ids by Atlas resource id."
  value       = module.network.subnet_ids
}

output "route_table_ids" {
  description = "Route table ids by Atlas resource id."
  value       = module.network.route_table_ids
}

output "security_group_ids" {
  description = "Security group ids by Atlas resource id."
  value       = module.edge.security_group_ids
}

output "alb_arns" {
  description = "Application load balancer ARNs by Atlas resource id."
  value       = module.edge.alb_arns
}

output "alb_dns_names" {
  description = "Application load balancer DNS names by Atlas resource id."
  value       = module.edge.alb_dns_names
}

output "target_group_arns" {
  description = "Target group ARNs by the Atlas relationship id of the routes_to that created them."
  value       = module.edge.target_group_arns
}

output "ecr_repository_urls" {
  description = "ECR repository URLs by Atlas resource id."
  value       = module.compute.ecr_repository_urls
}

output "iam_role_arns" {
  description = "IAM role ARNs by Atlas resource id."
  value       = module.compute.iam_role_arns
}

output "ecs_cluster_arns" {
  description = "ECS cluster ARNs by Atlas resource id."
  value       = module.compute.ecs_cluster_arns
}

output "ecs_task_definition_arns" {
  description = "ECS task definition ARNs by Atlas resource id."
  value       = module.compute.ecs_task_definition_arns
}

output "ecs_service_names" {
  description = "ECS service names by Atlas resource id."
  value       = module.compute.ecs_service_names
}

output "db_instance_ids" {
  description = "RDS PostgreSQL instance ids by Atlas resource id."
  value       = module.data.db_instance_ids
}

output "db_instance_endpoints" {
  description = "RDS PostgreSQL endpoints (host:port) by Atlas resource id."
  value       = module.data.db_instance_endpoints
}

output "db_master_secret_arns" {
  description = "Secrets Manager ARNs of the managed master passwords by Atlas resource id."
  value       = module.data.db_master_secret_arns
}

output "s3_bucket_ids" {
  description = "S3 bucket names by Atlas resource id."
  value       = module.data.s3_bucket_ids
}

output "s3_bucket_arns" {
  description = "S3 bucket ARNs by Atlas resource id."
  value       = module.data.s3_bucket_arns
}
