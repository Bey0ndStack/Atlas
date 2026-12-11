locals {
  repositories = toset(["web", "api", "migrate"])

  ecr_lifecycle = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the most recent images only"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = var.ecr_keep_images
      }
      action = { type = "expire" }
    }]
  })
}

resource "aws_ecr_repository" "app" {
  #checkov:skip=CKV_AWS_136:AES-256 server-side encryption is enough; a customer-managed KMS key adds cost.
  for_each             = local.repositories
  name                 = "${var.name_prefix}/${each.key}"
  image_tag_mutability = "IMMUTABLE"
  force_delete         = false

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "app" {
  for_each   = aws_ecr_repository.app
  repository = each.value.name
  policy     = local.ecr_lifecycle
}
