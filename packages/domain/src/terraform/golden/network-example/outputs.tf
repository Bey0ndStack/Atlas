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
