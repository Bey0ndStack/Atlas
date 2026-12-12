output "ecr_repository_urls" {
  description = "ECR repository URLs by Atlas resource id."

  value = {}
}

output "iam_role_arns" {
  description = "IAM role ARNs by Atlas resource id."

  value = {}
}

output "ecs_cluster_arns" {
  description = "ECS cluster ARNs by Atlas resource id."

  value = {
    app_cluster = aws_ecs_cluster.app_cluster.arn
  }
}

output "ecs_task_definition_arns" {
  description = "ECS task definition ARNs by Atlas resource id."

  value = {
    app_task = aws_ecs_task_definition.app_task.arn
  }
}

output "ecs_service_names" {
  description = "ECS service names by Atlas resource id."

  value = {
    app_service = aws_ecs_service.app_service.name
  }
}
