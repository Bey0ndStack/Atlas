output "db_instance_ids" {
  description = "RDS PostgreSQL instance ids by Atlas resource id."

  value = {
    app_db = aws_db_instance.app_db.id
  }
}

output "db_instance_endpoints" {
  description = "RDS PostgreSQL endpoints (host:port) by Atlas resource id."

  value = {
    app_db = aws_db_instance.app_db.endpoint
  }
}

output "db_master_secret_arns" {
  description = "Secrets Manager ARNs of the managed master passwords by Atlas resource id."

  value = {
    app_db = aws_db_instance.app_db.master_user_secret[0].secret_arn
  }
}

output "s3_bucket_ids" {
  description = "S3 bucket names by Atlas resource id."

  value = {}
}

output "s3_bucket_arns" {
  description = "S3 bucket ARNs by Atlas resource id."

  value = {}
}
