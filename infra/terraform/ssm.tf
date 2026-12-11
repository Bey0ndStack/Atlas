# Non-secret configuration read by the deploy scripts on the instance. Secrets (SMTP credentials, AI keys, the
# generated AUTH_SECRET and database password) live under <prefix>/env/ as SecureString parameters that are never
# managed by Terraform, so they stay out of the state file.
locals {
  config_parameters = {
    domain        = local.hostname
    backup_bucket = aws_s3_bucket.data.id
    ecr_registry  = local.registry
  }
}

resource "aws_ssm_parameter" "config" {
  #checkov:skip=CKV2_AWS_34:These parameters hold no secrets (host name, bucket name, registry host).
  for_each = local.config_parameters
  name     = "${local.ssm_prefix}/config/${each.key}"
  type     = "String"
  value    = each.value
}
