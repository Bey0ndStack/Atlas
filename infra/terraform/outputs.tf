output "instance_id" {
  description = "EC2 instance ID. Connect with: aws ssm start-session --target <id>"
  value       = aws_instance.this.id
}

output "public_ip" {
  description = "Elastic IP of the instance."
  value       = aws_eip.this.public_ip
}

output "app_url" {
  description = "Public URL of Atlas (APP_URL)."
  value       = "https://${local.hostname}"
}

output "deploy_role_arn" {
  description = "Set as the AWS_DEPLOY_ROLE_ARN repository variable for the Deploy workflow."
  value       = aws_iam_role.deploy.arn
}

output "backup_bucket" {
  description = "S3 bucket for database dumps and release bundles."
  value       = aws_s3_bucket.data.id
}

output "ecr_repositories" {
  description = "ECR repository URLs by service."
  value       = { for name, repository in aws_ecr_repository.app : name => repository.repository_url }
}

output "ssm_env_prefix" {
  description = "Create secrets under this path as SecureString parameters (one parameter per environment variable)."
  value       = "${local.ssm_prefix}/env/"
}

output "ses_dkim_tokens" {
  description = "DKIM tokens to publish as CNAME records when ses_identity is a domain."
  value       = try(aws_sesv2_email_identity.this[0].dkim_signing_attributes[0].tokens, [])
}
