variable "aws_region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "eu-west-1"
}

variable "project" {
  description = "Project name used in resource Name tags."
  type        = string
}

variable "environment" {
  description = "Environment name used in resource Name tags, for example dev or prod."
  type        = string
}
