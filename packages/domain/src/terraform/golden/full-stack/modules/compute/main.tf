resource "aws_ecs_cluster" "app_cluster" {
  name = "${var.name_prefix}-app_cluster"
  tags = { Name = "${var.name_prefix}-app_cluster" }

  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

resource "aws_ecs_task_definition" "app_task" {
  family                   = "${var.name_prefix}-app_task"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "512"
  memory                   = "1024"
  tags                     = { Name = "${var.name_prefix}-app_task" }

  container_definitions = jsonencode([
    {
      name         = "app_task"
      image        = "public.ecr.aws/nginx/nginx:stable"
      essential    = true
      portMappings = [{ containerPort = 8080, protocol = "tcp" }]
    }
  ])
}

resource "aws_ecs_service" "app_service" {
  name            = "${var.name_prefix}-app_service"
  cluster         = aws_ecs_cluster.app_cluster.arn
  task_definition = aws_ecs_task_definition.app_task.arn
  desired_count   = 2
  launch_type     = "FARGATE"
  tags            = { Name = "${var.name_prefix}-app_service" }

  network_configuration {
    subnets         = [var.subnet_ids["private_a"], var.subnet_ids["private_b"]]
    security_groups = [var.security_group_ids["app_sg"]]
  }
}
