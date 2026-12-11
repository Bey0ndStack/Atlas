locals {
  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    region     = var.region
    ssm_prefix = local.ssm_prefix
  })
}

resource "aws_eip" "this" {
  domain = "vpc"
  tags   = { Name = local.name }
}

resource "aws_instance" "this" {
  #checkov:skip=CKV_AWS_88:The instance is the public web server; it needs a public address (Elastic IP).
  #checkov:skip=CKV_AWS_126:Detailed monitoring costs extra; basic 5-minute metrics are enough for a single instance.
  #checkov:skip=CKV_AWS_135:EBS optimization is on by default for t3/t4g.
  ami                         = nonsensitive(data.aws_ssm_parameter.ubuntu_ami.value)
  instance_type               = var.instance_type
  subnet_id                   = local.subnet_id
  vpc_security_group_ids      = [aws_security_group.web.id]
  iam_instance_profile        = aws_iam_instance_profile.instance.name
  associate_public_ip_address = true
  disable_api_termination     = var.protect_instance
  user_data                   = local.user_data
  user_data_replace_on_change = false
  monitoring                  = false

  # IMDSv2 only, hop limit 1: containers cannot reach the instance credentials.
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_gb
    encrypted             = true
    delete_on_termination = true
  }

  tags = { Name = local.name }

  lifecycle {
    # A newer AMI or edited bootstrap script must not replace the machine that holds the database.
    ignore_changes = [ami, user_data]
  }
}

resource "aws_eip_association" "this" {
  instance_id   = aws_instance.this.id
  allocation_id = aws_eip.this.id
}

resource "aws_route53_record" "app" {
  count   = var.route53_zone_id != "" && var.domain != "" ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.domain
  type    = "A"
  ttl     = 300
  records = [aws_eip.this.public_ip]
}
