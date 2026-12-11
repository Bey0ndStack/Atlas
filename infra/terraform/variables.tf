variable "region" {
  description = "AWS region. eu-central-1 (Frankfurt) is the nearest enabled region to Egypt on this account."
  type        = string
  default     = "eu-central-1"
}

variable "environment" {
  description = "Environment name; used in resource names and the SSM parameter prefix."
  type        = string
  default     = "prod"
}

variable "name_prefix" {
  description = "Prefix for resource names."
  type        = string
  default     = "atlas"
}

variable "instance_type" {
  description = "EC2 instance type. t4g.small (Arm, 2 vCPU, 2 GiB) is the cheapest size that runs the whole stack; use t3a.small if the CI image platform is switched to linux/amd64."
  type        = string
  default     = "t4g.small"
}

variable "root_volume_gb" {
  description = "Root gp3 volume size in GiB (OS, Docker images and the PostgreSQL data directory)."
  type        = number
  default     = 30
}

variable "protect_instance" {
  description = "Enable EC2 termination protection."
  type        = bool
  default     = true
}

variable "domain" {
  description = "Public host name for the app (an A record to the Elastic IP is needed unless route53_zone_id is set). Empty uses <elastic-ip>.sslip.io, which gets a real certificate without owning a domain."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Optional Route 53 hosted zone ID that contains var.domain; when set, Terraform creates the A record."
  type        = string
  default     = ""
}

variable "github_repository" {
  description = "GitHub repository (owner/name) allowed to assume the deploy role through OIDC."
  type        = string
  default     = "Bey0ndStack/Atlas"
}

variable "github_oidc_subject_prefix" {
  description = "Subject-claim prefix GitHub puts in its OIDC tokens, e.g. repo:OWNER@OWNER_ID/REPO@REPO_ID. Empty = repo:<github_repository>. Read the real value from the failed AssumeRoleWithWebIdentity event in CloudTrail (userName) if role assumption is denied."
  type        = string
  default     = ""
}

variable "github_deploy_environment" {
  description = "GitHub Actions environment whose runs may assume the deploy role."
  type        = string
  default     = "production"
}

variable "backup_retention_days" {
  description = "Days to keep nightly database dumps in S3."
  type        = number
  default     = 30
}

variable "ecr_keep_images" {
  description = "Number of images to keep per ECR repository."
  type        = number
  default     = 5
}

variable "alert_email" {
  description = "E-mail address for AWS Budgets alerts. Empty disables the budget."
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  description = "Monthly cost budget in USD for the whole account (alerts at 80 percent forecast and 100 percent actual)."
  type        = number
  default     = 30
}

variable "ses_identity" {
  description = "Optional Amazon SES identity (domain or e-mail address) to create. Empty creates nothing."
  type        = string
  default     = ""
}
