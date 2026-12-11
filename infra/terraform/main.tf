data "aws_caller_identity" "current" {}

data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }

  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}

data "aws_ec2_instance_type" "this" {
  instance_type = var.instance_type
}

# Canonical's public SSM parameter always points at the current Ubuntu 24.04 LTS image for the architecture.
data "aws_ssm_parameter" "ubuntu_ami" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/${local.architecture}/hvm/ebs-gp3/ami-id"
}

# The account already has the GitHub OIDC provider (one per URL is allowed); it is referenced, never created here.
data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

locals {
  name         = "${var.name_prefix}-${var.environment}"
  architecture = contains(data.aws_ec2_instance_type.this.supported_architectures, "arm64") ? "arm64" : "amd64"
  subnet_id    = sort(data.aws_subnets.default.ids)[0]
  hostname     = var.domain != "" ? var.domain : "${replace(aws_eip.this.public_ip, ".", "-")}.sslip.io"
  ssm_prefix   = "/${var.name_prefix}/${var.environment}"
  bucket_name  = "${local.name}-${data.aws_caller_identity.current.account_id}"
  registry     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.region}.amazonaws.com"
}
