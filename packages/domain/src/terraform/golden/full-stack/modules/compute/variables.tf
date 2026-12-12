variable "name_prefix" {
  description = "Prefix for resource Name tags, <project>-<environment>."
  type        = string
}

variable "vpc_ids" {
  description = "VPC ids by Atlas resource id."
  type        = map(string)
}

variable "subnet_ids" {
  description = "Subnet ids by Atlas resource id."
  type        = map(string)
}

variable "security_group_ids" {
  description = "Security group ids by Atlas resource id."
  type        = map(string)
}
